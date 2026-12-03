// Registry coverage and policy boundaries; all acknowledgement fixtures are synthetic.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as drift from "../scripts/authored-reading-drift.mjs";

assert.equal(typeof drift.validateRegistryAuthoredReadings, "function",
  "the registry gate must enumerate dated readings without a caller-supplied preset list");
const require = createRequire(import.meta.url);
const E = require("../site/engine.js");
let failures = 0, checks = 0;
function check(name, fn) {
  checks++;
  try { fn(); console.log("PASS  " + name); }
  catch (error) { failures++; console.error("FAIL  " + name + ": " + error.message); }
}
const evaluatedAt = "2026-11-05";
const reading = p => E.workload(E.applyPresetSettings(
  E.MODELS.find(m => m.id === p.statedReading.authoredAgainst.model), p,
  { mode: "explicit", profileId: p.statedReading.authoredAgainst.profileId },
)).margin * 100;
function preset(id, offset = 0) {
  const p = { id, kind: "lens", trendBaseline: 0,
    set: { hwMode: "rent", util: 60, blend: { h100: 100 }, batchShare: 0, discount: 0 },
    statedReading: { authoredAgainst: { date: "2026-08-07", engine: "synthetic-history",
      computed: 0, model: "opus", profileId: "reference" } } };
  p.statedReading.authoredAgainst.computed = reading(p) + offset;
  return p;
}
const first = preset("synthetic-first", 1), second = preset("synthetic-second", 2);
const options = (presets = [first, second]) => ({
  engine: { ...E, PERSPECTIVES: presets }, engineId: "synthetic-engine", evaluatedAt,
});
const validate = (policy, presets) => drift.validateRegistryAuthoredReadings(policy, options(presets));
const policy = { tolerancePoints: 0, decisions: [] };

check("registry enumerates every dated reading and rejects undecided drift", () => {
  const result = validate(policy);
  assert.equal(result.ok, false);
  assert.deepEqual(result.readings.map(r => r.presetId), [first.id, second.id]);
  assert.deepEqual(result.readings.map(r => r.status), ["undecided", "undecided"]);
  assert.equal(result.errors.length, 2);
});
check("a declared tolerance covers only drift at or below its boundary", () => {
  assert.equal(validate({ tolerancePoints: 2 }).ok, true);
  const result = validate({ tolerancePoints: 1 });
  assert.equal(result.ok, false);
  assert.deepEqual(result.readings.map(r => r.status), ["within-tolerance", "undecided"]);
});
check("legacy quotations without a dated record are outside this gate", () => {
  const legacy = { ...preset("synthetic-legacy"), statedReading: { central: 42 } };
  const result = validate(policy, [preset("synthetic-current"), legacy]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.readings.map(r => r.presetId), ["synthetic-current"]);
});
for (const authoredAgainst of [null, {}, false, "broken"]) {
  check("malformed dated records are included and fail closed: " + JSON.stringify(authoredAgainst), () => {
    const p = preset("synthetic-malformed"); p.statedReading.authoredAgainst = authoredAgainst;
    const result = validate(policy, [preset("synthetic-current"), p]);
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /require authoredAgainst/);
    assert.equal(result.readings.length, 1);
  });
}
for (const extra of ["presets", "evaluatedAt", "engine", "engineId", "displayedReading", "tolerancePoint"]) {
  check("policy cannot override registry scope or silently add fields: " + extra, () => {
    const result = validate({ ...policy, [extra]: [] });
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /only tolerancePoints and decisions/);
    assert.deepEqual(result.readings, []);
  });
}
for (const invalid of [null, [], "policy", 1]) {
  check("non-object policy fails closed: " + JSON.stringify(invalid), () => {
    assert.equal(validate(invalid).ok, false);
  });
}
check("no tolerance is inferred from display thresholds or missing input", () => {
  const result = validate({});
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /declare a finite nonnegative tolerancePoints/);
});
check("an empty or missing registry fails rather than certifying zero readings", () => {
  assert.equal(validate(policy, []).ok, false);
  const result = drift.validateRegistryAuthoredReadings(policy, { ...options(), engine: {} });
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /registry/);
});
check("one dated synthetic decision cannot acknowledge a different reading", () => {
  const readings = validate(policy).readings;
  const decisions = readings.map((r, i) => ({ id: "synthetic-decision-" + i,
    date: evaluatedAt, reason: "Synthetic test acknowledgement only.", binding: r.binding }));
  assert.equal(validate({ ...policy, decisions: decisions.slice(0, 1) }).ok, false);
  const result = validate({ ...policy, decisions });
  assert.equal(result.ok, true);
  assert.deepEqual(result.readings.map(r => r.status), ["acknowledged", "acknowledged"]);
});
check("registry evaluation does not mutate the policy or engine registry", () => {
  const records = structuredClone([first, second]), before = structuredClone(records);
  const input = structuredClone(policy); validate(input, records);
  assert.deepEqual(input, policy); assert.deepEqual(records, before);
});

const dir = mkdtempSync(join(tmpdir(), "authored-reading-registry-"));
try {
  const path = join(dir, "policy.json");
  function run(value) {
    writeFileSync(path, JSON.stringify(value));
    return drift.runCli(["--registry", path]);
  }
  check("CLI recomputes all actual dated registry records using the local engine", () => {
    const result = run(policy);
    const dated = E.PERSPECTIVES.filter(p => p.statedReading && Object.hasOwn(p.statedReading, "authoredAgainst"));
    assert.ok(dated.length > 0);
    assert.deepEqual(result.report.readings.map(r => r.presetId), dated.map(p => p.id));
    for (const [i, p] of dated.entries()) {
      assert.equal(result.report.readings[i].computed, reading(p));
      assert.match(result.report.readings[i].binding.evaluatedEngine, /^sha256:[a-f0-9]{64}$/);
    }
    assert.equal(result.exitCode, result.report.ok ? 0 : 1);
  });
  check("CLI requires an explicit policy path and rejects extra arguments", () => {
    for (const args of [[], ["--registry"], ["--registry", path, path], ["--unknown", path]]) {
      const result = drift.runCli(args);
      assert.equal(result.exitCode, 1); assert.match(result.report.errors[0], /usage:/);
    }
  });
  check("CLI cannot accept a caller-selected subset or a backdated evaluation", () => {
    for (const injected of [{ presets: [] }, { evaluatedAt: "2026-08-07" }]) {
      const result = run({ ...policy, ...injected });
      assert.equal(result.exitCode, 1);
      assert.match(result.report.errors[0], /only tolerancePoints and decisions/);
    }
  });
  check("CLI fails on missing or malformed policy files", () => {
    writeFileSync(path, "{broken-json");
    for (const file of [path, join(dir, "missing.json")]) {
      const result = drift.runCli(["--registry", file]);
      assert.equal(result.exitCode, 1);
      assert.deepEqual(result.report.errors, ["unable to read or parse input JSON"]);
    }
  });
} finally { rmSync(dir, { recursive: true, force: true }); }
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
check("the default suite runs both the original validator and registry regressions", () => {
  for (const name of ["authored-reading-drift", "authored-reading-registry"]) {
    assert.ok(pkg.scripts.test.split(" && ").includes(`node tests/${name}.test.mjs`), name + " must run under npm test");
  }
});
check("the package exposes the registry check with an explicit policy argument", () => {
  assert.equal(pkg.scripts["check:authored-readings"], "node scripts/authored-reading-drift.mjs --registry");
});
console.log(failures ? `${failures}/${checks} FAIL` : `ALL PASS (${checks} registry checks)`);
process.exitCode = failures ? 1 : 0;
