/* Exercise the real W-4u scheduling block with synthetic host metrics and browsers.
   No Chrome, live state or wall-clock waits are needed to prove the deadline policy. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./default-window-cdp.test.mjs", import.meta.url), "utf8");
const start = source.indexOf("      const sweepLoad =");
const block = source.slice(start < 0 ? source.indexOf("      const withinBound =") : start,
  source.indexOf("      const judge ="));

function sweep(load, cores, browser = () => new Promise(() => {})) {
  const timers = [], cleared = [];
  const context = {
    loadavg: () => [load, load, load], availableParallelism: () => cores,
    withBrowser: browser,
    setTimeout: (fn, ms) => { const timer = { fn, ms, unref() {} }; timers.push(timer); return timer; },
    clearTimeout: timer => cleared.push(timer),
  };
  runInNewContext(block + "\nresult = runSweep({}, undefined);", context);
  return { timers, cleared, result: context.result };
}

test("idle and fully utilised hosts retain the 200 s sweep deadline", () => {
  for (const load of [0, 12, 24]) assert.equal(sweep(load, 24).timers[0].ms, 200000);
});

test("busy hosts scale the deadline by runnable load per available CPU", () => {
  assert.equal(sweep(30, 24).timers[0].ms, 250000);
  assert.equal(sweep(50, 24).timers[0].ms, 416667);
  assert.equal(sweep(70, 24).timers[0].ms, 583334);
  assert.equal(sweep(8, 4).timers[0].ms, 400000);
});

test("extreme load stays bounded and invalid metrics use the base deadline", () => {
  assert.equal(sweep(2400, 24).timers[0].ms, 800000);
  for (const [load, cores] of [[NaN, 24], [Infinity, 24], [48, 0], [0, 0], [-1, 24]])
    assert.equal(sweep(load, cores).timers[0].ms, 200000);
});

test("a stalled sweep still returns a failure at its scaled deadline", async () => {
  const run = sweep(48, 24);
  run.timers[0].fn();
  assert.equal((await run.result).error, "the sweep did not finish within 400 s");
});

test("completed coverage is forwarded unchanged and its timer is cleared", async () => {
  const coverage = { states: 180, reached: 180, persisted: 1600, failures: [] };
  const run = sweep(48, 24, () => Promise.resolve(coverage));
  assert.equal(await run.result, coverage);
  assert.deepEqual(run.cleared, run.timers);
});

test("a failed browser still fails the sweep and clears its timer", async () => {
  const run = sweep(48, 24, () => Promise.reject(new Error("synthetic browser died")));
  assert.equal((await run.result).error, "the sweep's browser failed: synthetic browser died");
  assert.deepEqual(run.cleared, run.timers);
});
