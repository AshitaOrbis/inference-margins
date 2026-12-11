import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Default to the adjacent repository; --source is only for base/tree evidence runs.
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 2 && args[0] === "--source"),
  "usage: node custom-fleet-malformed-rows.test.mjs [--source <dir>]");
const source = realpathSync(args.length ? resolve(args[1]) : fileURLToPath(new URL("..", import.meta.url)));
const require = createRequire(import.meta.url);
const enginePath = join(source, "site/engine.js");
const fleetPath = join(source, "site/custom-fleets.js");
for (const path of [enginePath, fleetPath]) {
  assert.equal(realpathSync(require.resolve(path)), path, "project module must resolve inside the selected repository");
}
const E = require(enginePath);
const CF = require(fleetPath);
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
    failed++; console.log("FAIL  " + name + " — AssertionError: " + error.message);
  }
}
function returns(fn, at) {
  let result;
  assert.doesNotThrow(() => { result = fn(); }, at + " threw instead of returning");
  return result;
}
const fleet = (legs, id = "cf:abcd") => ({
  id, name: "test", epoch: E.DEFAULTS_EPOCH, clonedFrom: null, legs,
});
const leg = () => ({
  donorKey: "h800", label: "test leg", sharePct: 100, overrides: {},
  basisDeclared: "inherit", family: CF.donorFamily("h800"),
});
function rejects(input, at) {
  const result = returns(() => CF.validateCustomFleet(input, { requireId: true }), at);
  assert.equal(result.ok, false, at + " must be rejected");
  assert.ok(result.errors.some(error => error.startsWith(at + ":")), at + " must name the indexed leg");
  return result;
}

test("legacy null leg returns an indexed validation error", () => {
  rejects(fleet([null]), "fleet.legs[0]");
});
test("legacy validation continues after a null leg", () => {
  const result = rejects(fleet([null, { ...leg(), donorKey: "unknown" }]), "fleet.legs[0]");
  assert.ok(result.errors.some(error => error.startsWith("fleet.legs[1].donorKey:")),
    "the next leg must still be validated");
});

/** Control: protect the 2026-09-19 sections sharePct-reduce guard against a null
 * leg dereference. It passes on base because sections skip legacy conversion. */
test("sections null leg remains an indexed validation error", () => {
  const { legs, ...header } = fleet([null]);
  rejects({ ...header, sections: [{
    id: "s1", label: "test section", sharePct: 100, basis: "inherit",
    rent: null, electricity: null, pue: null, tco: null, dcRef: null,
    provenance: null, legs,
  }] }, "section[0].legs[0]");
});

function withStore(fleets, fn) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const cached = require.cache[fleetPath];
  const serialized = JSON.stringify({ v: 1, fleets });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem(key) { assert.equal(key, CF.CF_STORE_KEY); return serialized; },
    setItem() { assert.fail("loading a store must not write to storage"); },
    removeItem() { assert.fail("loading a store must not remove storage"); },
  } });
  try { fn(); }
  finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
    if (cached) require.cache[fleetPath] = cached;
    else delete require.cache[fleetPath];
  }
}
function assertStore(loaded, bad, good) {
  assert.deepEqual(Object.keys(loaded.valid), [good.id], "only the valid sibling is offered");
  assert.deepEqual(loaded.valid[good.id], CF.validateCustomFleet(good, { requireId: true }).fleet,
    "the valid sibling is normalized without loss");
  assert.deepEqual(loaded.raw[bad.id], bad, "the rejected row survives verbatim in raw");
  assert.deepEqual(loaded.raw[good.id], good, "the valid raw sibling survives verbatim");
}
const bad = fleet([null]);
const good = fleet([leg()], "cf:good");
test("store load keeps a null-leg row raw and its valid sibling available", () => {
  withStore({ [bad.id]: bad, [good.id]: good }, () => {
    assertStore(returns(() => CF.loadCustomFleetStore(), "store load"), bad, good);
  });
});
test("cold module load tolerates the same mixed store", () => {
  withStore({ [bad.id]: bad, [good.id]: good }, () => {
    delete require.cache[fleetPath];
    const cold = returns(() => require(fleetPath), "module load");
    assertStore({ valid: cold.CF_RUNTIME.saved, raw: cold.CF_RUNTIME.rawStore }, bad, good);
  });
});

/** Control: preserve the loader's existing non-destructive handling of rows
 * rejected without a null leg. Base already returns errors for unknown donors. */
test("store still preserves other rejected rows", () => {
  const rejected = fleet([{ ...leg(), donorKey: "unknown" }]);
  withStore({ [rejected.id]: rejected, [good.id]: good }, () => {
    assertStore(returns(() => CF.loadCustomFleetStore(), "control store load"), rejected, good);
  });
});

console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
