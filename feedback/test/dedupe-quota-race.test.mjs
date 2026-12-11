// Regression for bq-1015 / inference.feedback_dedupe_quota_race_01: concurrent
// duplicate feedback submissions must not consume more than one global-quota
// slot. Exercises the REAL worker.js (default fetch handler + exported
// RateLimiterDO) against fake D1 / Durable-Object bindings; no network I/O.
// bq-2934: a quota reservation must survive a failed insert without preventing
// a later retry from storing the body or charging another global slot.
//
// The fakes below deliberately model the two properties the vulnerability
// depends on:
//  - Fake D1's duplicate-check SELECT is gated on a two-party barrier, so
//    BOTH racing requests are forced to observe "no row yet" before either
//    one inserts — the worst-case interleaving the finding describes.
//  - The fake Durable Object namespace serializes fetch() calls per object
//    id (a per-id queue), matching real Cloudflare DO semantics (input-gate
//    serialization) instead of relying on incidental JS microtask ordering.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { RateLimiterDO } from "../src/worker.js";

const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function twoPartyBarrier() {
  let arrivals = 0;
  let release;
  const gate = new Promise((res) => { release = res; });
  return async function arrive() {
    arrivals += 1;
    if (arrivals >= 2) release();
    await gate;
  };
}

function makeFakeD1({ onDupSelect, failInserts = 0 } = {}) {
  const rows = new Map(); // body_hash -> stored row
  let insertAttempts = 0;
  let uniqueConflicts = 0;
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.startsWith("SELECT 1 FROM feedback WHERE body_hash")) {
                const bodyHash = args[0];
                const row = rows.has(bodyHash) ? { 1: 1 } : null;
                if (onDupSelect) await onDupSelect();
                return row;
              }
              throw new Error("unexpected first(): " + sql);
            },
            async run() {
              if (sql.startsWith("INSERT INTO feedback")) {
                insertAttempts += 1;
                if (insertAttempts <= failInserts) {
                  throw new Error("simulated transient D1 insert failure");
                }
                const [, , , , bodyText, bodyHash] = args; // matches worker.js's bind() order
                if (rows.has(bodyHash)) {
                  uniqueConflicts += 1;
                  throw new Error("UNIQUE constraint failed: feedback.body_hash");
                }
                rows.set(bodyHash, { bodyText });
                return { success: true };
              }
              throw new Error("unexpected run(): " + sql);
            },
          };
        },
      };
    },
    _rowCount: () => rows.size,
    _insertAttempts: () => insertAttempts,
    _uniqueConflicts: () => uniqueConflicts,
  };
}

function makeMemoryStorage() {
  const store = new Map();
  return {
    async get(key) { return store.get(key); },
    async put(key, val) { store.set(key, val); },
    async setAlarm() {},
    async deleteAll() { store.clear(); },
  };
}

function makeFakeDONamespace() {
  const instances = new Map(); // id -> { obj, queue }
  return {
    idFromName(name) { return name; },
    get(id) {
      if (!instances.has(id)) {
        instances.set(id, { obj: new RateLimiterDO({ storage: makeMemoryStorage() }), queue: Promise.resolve() });
      }
      const entry = instances.get(id);
      return {
        fetch(url, init) {
          // A second call into the SAME DO id must not start until the first has fully
          // completed — this is what makes the check-and-increment atomic in production,
          // and it is exactly the property the fix in worker.js relies on.
          const run = entry.queue.then(() => entry.obj.fetch(new Request(url, init)));
          entry.queue = run.then(() => {}, () => {});
          return run;
        },
      };
    },
    async _counter(name) {
      return structuredClone(await instances.get(name)?.obj.state.storage.get("counter"));
    },
  };
}

function makeEnv({ onDupSelect, failInserts = 0, globalLimit = 2 } = {}) {
  return {
    IP_HASH_SALT: "test-salt",
    TURNSTILE_SECRET: "test-secret",
    ALLOWED_ORIGINS: "https://example.test",
    RATE_PER_IP_PER_HOUR: 100, // high enough that only the GLOBAL limiter is under test
    RATE_GLOBAL_PER_DAY: globalLimit,
    FEEDBACK_DB: makeFakeD1({ onDupSelect, failInserts }),
    RATE_LIMITER: makeFakeDONamespace(),
  };
}

function submitRequest(body, accept = "application/json", token = "tok") {
  const form = new URLSearchParams({ body, "cf-turnstile-response": token });
  return new Request("https://example.test/submit", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: accept,
      Origin: "https://example.test",
      "CF-Connecting-IP": "203.0.113.7",
    },
    body: form.toString(),
  });
}

async function withFakeTurnstile(run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url) === TURNSTILE_URL) {
      return Response.json({ success: true, action: "feedback_submit", hostname: "example.test" });
    }
    throw new Error("unexpected network fetch in test: " + url);
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

test("concurrent identical submissions: one stored row, one global quota charge", async () => {
  await withFakeTurnstile(async () => {
    const barrier = twoPartyBarrier();
    const env = makeEnv({ onDupSelect: barrier, globalLimit: 2 });

    const sameBody = "the exact same feedback text, racing itself";
    const [resA, resB] = await Promise.all([
      worker.fetch(submitRequest(sameBody), env),
      worker.fetch(submitRequest(sameBody), env),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 409], "exactly one racing submission is accepted, the other rejected as a duplicate");
    assert.equal(env.FEEDBACK_DB._rowCount(), 1, "exactly one row is stored");
    assert.equal(env.FEEDBACK_DB._insertAttempts(), 2, "both reservations reach the insert");
    assert.equal(env.FEEDBACK_DB._uniqueConflicts(), 1, "the unique index rejects the stored duplicate");

    // The observable consequence the finding describes: with a global limit of 2, a
    // race between two copies of ONE duplicate submission must leave at least one slot
    // free for a genuinely distinct submission afterward. Pre-fix, both racing requests
    // each burned a slot (2/2 consumed for 1 stored row), so this next distinct
    // submission got 429 even though the service had only ever stored one real item.
    const distinctBody = "a completely different piece of feedback, not part of the race";
    const resC = await worker.fetch(submitRequest(distinctBody), env);
    assert.equal(resC.status, 200, "a distinct submission after the race must still be admitted (quota was not double-charged)");
    assert.equal(env.FEEDBACK_DB._rowCount(), 2, "the distinct submission is stored as a second row");
  });
});

test("sanity: a genuinely oversubscribed global quota still rejects with 429", async () => {
  await withFakeTurnstile(async () => {
    const env = makeEnv({ globalLimit: 1 });
    const first = await worker.fetch(submitRequest("first distinct body"), env);
    assert.equal(first.status, 200);
    const second = await worker.fetch(submitRequest("second, different, distinct body"), env);
    assert.equal(second.status, 429, "the global cap still bites for genuinely distinct submissions");
  });
});

for (const globalLimit of [1, 2]) {
  test(`a failed insert can be retried without a second quota charge (limit ${globalLimit})`, async () => {
    await withFakeTurnstile(async () => {
      const env = makeEnv({ failInserts: 1, globalLimit });
      const body = "a synthetic correction whose first insert fails";
      const first = await worker.fetch(submitRequest(body, "application/json", "first-token"), env);
      assert.equal(first.status, 500);
      assert.deepEqual(await first.json(), { ok: false, error: "Internal error." });
      assert.equal(first.headers.get("Cache-Control"), "no-store");
      assert.equal(first.headers.get("Access-Control-Allow-Origin"), "https://example.test");
      assert.equal(env.FEEDBACK_DB._rowCount(), 0);
      assert.equal(env.FEEDBACK_DB._insertAttempts(), 1);
      const reserved = await env.RATE_LIMITER._counter("global");
      assert.equal(reserved.n, 1);
      assert.equal(reserved.seen.length, 1);

      const retry = await worker.fetch(submitRequest(body, "application/json", "fresh-token"), env);
      assert.equal(retry.status, 200, "a reserved body with no stored row must be insertable");
      assert.deepEqual(await retry.json(), { ok: true, message: "Thank you — your feedback was recorded." });
      assert.equal(env.FEEDBACK_DB._rowCount(), 1);
      assert.equal(env.FEEDBACK_DB._insertAttempts(), 2);
      assert.deepEqual(await env.RATE_LIMITER._counter("global"), reserved);

      const duplicate = await worker.fetch(submitRequest(body, "application/json", "another-token"), env);
      assert.equal(duplicate.status, 409, "stored duplicates still take the D1 SELECT fast path");
      assert.equal(env.FEEDBACK_DB._insertAttempts(), 2);
      assert.deepEqual(await env.RATE_LIMITER._counter("global"), reserved);

      const distinct = await worker.fetch(submitRequest("a distinct synthetic correction"), env);
      assert.equal(distinct.status, globalLimit === 1 ? 429 : 200);
      assert.equal(env.FEEDBACK_DB._rowCount(), globalLimit);
      const overCap = await worker.fetch(submitRequest("another distinct synthetic correction"), env);
      assert.equal(overCap.status, 429, "genuinely new bodies still respect the global cap");
      assert.equal((await env.RATE_LIMITER._counter("global")).n, globalLimit);
    });
  });
}

test("repeated insert failures remain errors until a retry stores the body", async () => {
  await withFakeTurnstile(async () => {
    const env = makeEnv({ failInserts: 2, globalLimit: 1 });
    const body = "a synthetic security contact note with repeated storage failures";
    for (const token of ["first-token", "second-token"]) {
      const response = await worker.fetch(submitRequest(body, "application/json", token), env);
      assert.equal(response.status, 500, "an unstored reservation is never reported as received");
      assert.equal(env.FEEDBACK_DB._rowCount(), 0);
    }
    const retry = await worker.fetch(submitRequest(body, "application/json", "third-token"), env);
    assert.equal(retry.status, 200);
    assert.equal(env.FEEDBACK_DB._rowCount(), 1);
    assert.equal(env.FEEDBACK_DB._insertAttempts(), 3);
    assert.equal((await env.RATE_LIMITER._counter("global")).n, 1);
  });
});

test("concurrent retries after a failed insert store one row under the original reservation", async () => {
  await withFakeTurnstile(async () => {
    const barrier = twoPartyBarrier();
    let selects = 0;
    const env = makeEnv({
      failInserts: 1,
      globalLimit: 1,
      onDupSelect: async () => { if (++selects > 1) await barrier(); },
    });
    const body = "a synthetic correction retried concurrently after a failed insert";
    assert.equal((await worker.fetch(submitRequest(body), env)).status, 500);
    const reserved = await env.RATE_LIMITER._counter("global");
    const retries = await Promise.all([
      worker.fetch(submitRequest(body, "application/json", "retry-a"), env),
      worker.fetch(submitRequest(body, "application/json", "retry-b"), env),
    ]);
    assert.deepEqual(retries.map((response) => response.status).sort(), [200, 409]);
    assert.equal(env.FEEDBACK_DB._rowCount(), 1);
    assert.equal(env.FEEDBACK_DB._insertAttempts(), 3);
    assert.equal(env.FEEDBACK_DB._uniqueConflicts(), 1);
    assert.deepEqual(await env.RATE_LIMITER._counter("global"), reserved);
  });
});

test("HTML acceptance and rejection pages link back without requiring scripts", async () => {
  await withFakeTurnstile(async () => {
    const env = makeEnv();
    const body = "a synthetic correction for the HTML response";
    const accepted = await worker.fetch(submitRequest(body, "text/html"), env);
    const duplicate = await worker.fetch(submitRequest(body, "text/html"), env);
    const unavailable = await worker.fetch(submitRequest(body, "text/html"), {});
    assert.equal(accepted.status, 200);
    assert.equal(duplicate.status, 409);
    assert.equal(unavailable.status, 503);

    for (const response of [accepted, duplicate, unavailable]) {
      assert.equal(response.headers.get("Content-Type"), "text/html; charset=utf-8");
      assert.equal(response.headers.get("Content-Security-Policy"),
        "default-src 'none'; style-src 'unsafe-inline'");
      const html = await response.text();
      assert.match(html, /<a href="https:\/\/margins\.ashitaorbis\.com\/#feedback">Back<\/a>/);
      assert.doesNotMatch(html, /javascript:|<script\b/i);
    }
  });
});
