// Offline authored-scope drift contract. Fixtures and decisions are synthetic.
// Run: node tests/authored-reading-drift.test.mjs
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";

const script = new URL("../scripts/authored-reading-drift.mjs", import.meta.url);
assert.ok(existsSync(script), "the offline validator must exist before authored drift can be enforced");
const { validateAuthoredReadings, runCli } = await import(script.href);
const require = createRequire(import.meta.url);
const E = require("../site/engine.js");
let failures = 0;
let checks = 0;
function check(name, fn) {
  checks++;
  try { fn(); console.log("PASS  " + name); }
  catch (error) { failures++; console.error("FAIL  " + name + ": " + error.message); }
}

const preset = () => ({
  id: "synthetic-estimate", kind: "lens", trendBaseline: 0,
  set: { hwMode: "rent", util: 60, blend: { h100: 100 }, batchShare: 0, discount: 0 },
  statedReading: { authoredAgainst: {
    date: "2026-08-07", engine: "synthetic-historical-engine", computed: 10,
    model: "opus", profileId: "reference",
  } },
});
const reading = p => E.workload(E.applyPresetSettings(
  E.MODELS.find(m => m.id === p.statedReading.authoredAgainst.model), p,
  { mode: "explicit", profileId: p.statedReading.authoredAgainst.profileId },
)).margin * 100;
const passingPreset = () => {
  const p = preset(); p.statedReading.authoredAgainst.computed = reading(p);
  return p;
};
function rejected(result, reason) {
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], reason);
  assert.deepEqual(result.readings, []);
}
function invalidDecision(result) {
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["decision 0: require unique id, reason, binding and a valid nonfuture date"]);
  assert.deepEqual(result.readings.map(r => r.status), ["within-tolerance"]);
}
const input = (p = preset()) => ({
  presets: [p], tolerancePoints: 0, decisions: [], evaluatedAt: "2026-10-11",
});
const validate = (p = preset(), changes = {}, options) =>
  validateAuthoredReadings({ ...input(p), ...changes }, options);
const undecided = validate();
const decision = () => ({
  id: "synthetic-decision", date: "2026-10-10", reason: "Synthetic acknowledgement of this exact evaluation.",
  binding: structuredClone(undecided.readings[0].binding),
});

check("drift above declared tolerance fails without a decision", () => {
  assert.equal(undecided.ok, false);
  assert.equal(undecided.readings[0].status, "undecided");
  assert.equal(undecided.readings[0].computed, reading(preset()));
});
check("zero drift passes without a decision", () => {
  assert.equal(validate(passingPreset()).ok, true);
  assert.equal(validate(passingPreset(), { tolerancePoints: 1000 }).ok, true);
});
check("tolerance boundary passes, strictly smaller tolerance fails", () => {
  const delta = undecided.readings[0].driftPoints;
  assert.equal(validate(preset(), { tolerancePoints: delta }).ok, true);
  assert.equal(validate(preset(), { tolerancePoints: delta - 1e-9 }).ok, false);
});
check("a small drift still fails when the explicit tolerance is zero", () => {
  const p = preset(); p.statedReading.authoredAgainst.computed = reading(p) + 0.01;
  assert.equal(validate(p).ok, false);
});
for (const tolerancePoints of [undefined, null, "0.05", -1, NaN, Infinity, -Infinity]) {
  check("reject malformed tolerance " + String(tolerancePoints), () => {
    rejected(validate(passingPreset(), { tolerancePoints }), /^declare a finite nonnegative tolerancePoints$/);
  });
}
check("a dated exact acknowledgement passes and reports its identity", () => {
  const result = validate(preset(), { decisions: [decision()] });
  assert.equal(result.ok, true);
  assert.equal(result.readings[0].status, "acknowledged");
  assert.equal(result.readings[0].decisionId, "synthetic-decision");
});
for (const [name, mutate] of [
  ["preset identity", p => { p.id = "other-synthetic-estimate"; }],
  ["model scope", p => { p.statedReading.authoredAgainst.model = E.MODELS.find(m => m.id !== "opus" && m.id !== "custom").id; }],
  ["traffic scope", p => { p.statedReading.authoredAgainst.profileId = E.TRAFFIC_PROFILES.find(t => t.id !== "reference").id; }],
  ["preset settings", p => { p.set.util = 61; }],
  ["lead baseline", p => { p.trendBaseline = 1; }],
  ["unevaluated input setting", p => { p.set.priceIn = 2; }],
  ["declared range", p => { p.set.dialRanges = { util: { lo: 50, mid: 60, hi: 70 } }; }],
  ["historical reading", p => { p.statedReading.authoredAgainst.computed = 11; }],
  ["historical engine", p => { p.statedReading.authoredAgainst.engine = "other-history"; }],
  ["authored date", p => { p.statedReading.authoredAgainst.date = "2026-08-08"; }],
]) {
  check("old decision cannot cover changed " + name, () => {
    const p = preset(); mutate(p);
    const result = validate(p, { decisions: [decision()] });
    assert.equal(result.ok, false);
    assert.equal(result.readings[0].status, "undecided");
  });
}
for (const key of ["evaluatedEngine", "evaluatedReading", "evaluatedSettings"]) {
  check("stale " + key + " binding fails", () => {
    const d = decision();
    if (key === "evaluatedReading") d.binding[key] += 1;
    else if (key === "evaluatedSettings") d.binding[key].util += 1;
    else d.binding[key] = "synthetic-stale-engine";
    assert.equal(validate(preset(), { decisions: [d] }).ok, false);
  });
}
for (const date of [undefined, "", "2026-02-30", "2026-08-06", "2026-10-12", "not-a-date"]) {
  check("undated, invalid, pre-authoring or future decision fails: " + String(date), () => {
    const d = decision(); d.date = date;
    if (date === "2026-08-06") {
      const result = validate(preset(), { decisions: [d] });
      assert.equal(result.ok, false);
      assert.deepEqual(result.errors, ["synthetic-estimate: drift exceeds tolerance without a matching dated decision"]);
      assert.equal(result.readings[0].status, "undecided");
    } else invalidDecision(validate(passingPreset(), { decisions: [d] }));
  });
}
for (const field of ["id", "reason", "binding"]) {
  check("decision requires " + field, () => {
    const d = decision(); delete d[field];
    invalidDecision(validate(passingPreset(), { decisions: [d] }));
  });
}
check("decision object key order has no effect", () => {
  const d = decision(); d.binding = Object.fromEntries(Object.entries(d.binding).reverse());
  assert.equal(validate(preset(), { decisions: [d] }).ok, true);
});
const authoredReason = /^preset 0: require authoredAgainst date, engine, model, profileId and finite computed reading$/;
const jsonReason = /^preset 0: records must contain only finite JSON values$/;
for (const [name, mutate, reason] of [
  ["missing record", p => { delete p.statedReading.authoredAgainst; }, authoredReason],
  ["missing scope", p => { delete p.statedReading.authoredAgainst.model; }, authoredReason],
  ["unknown model", p => { p.statedReading.authoredAgainst.model = "missing"; }, /unknown authored model or traffic profile/],
  ["missing traffic", p => { delete p.statedReading.authoredAgainst.profileId; }, authoredReason],
  ["unknown traffic", p => { p.statedReading.authoredAgainst.profileId = "missing"; }, /unknown authored model or traffic profile/],
  ["missing historical engine", p => { delete p.statedReading.authoredAgainst.engine; }, authoredReason],
  ["invalid date", p => { p.statedReading.authoredAgainst.date = "2026-02-30"; }, authoredReason],
  ["future authored date", p => { p.statedReading.authoredAgainst.date = "2026-10-12"; }, authoredReason],
  ["missing settings", p => { delete p.set; }, /require preset settings and a known preset kind/],
  ["string setting", p => { p.set.util = "60"; }, /invalid preset settings:.*util/],
  ["non-finite setting", p => { p.set.util = Infinity; }, jsonReason],
  ["unknown setting", p => { p.set.unknownDial = 1; }, /invalid preset settings:.*unknownDial/],
  ["invalid lead", p => { p.trendBaseline = NaN; }, jsonReason],
  ["locked traffic mismatch", p => { p.kind = "replay"; p.set.ioRatio = 2; p.set.cacheHit = 0; }, /resolved traffic differs from the authored profile/],
]) {
  check("invalid authored input fails: " + name, () => {
    const p = passingPreset(); mutate(p);
    rejected(validate(p, { tolerancePoints: 1000 }), reason);
  });
}
for (const computed of [undefined, null, "10", NaN, Infinity, -Infinity]) {
  check("non-finite or nonnumeric historical reading fails: " + String(computed), () => {
    const p = passingPreset(); p.statedReading.authoredAgainst.computed = computed;
    rejected(validate(p), authoredReason);
  });
}
for (const margin of [NaN, Infinity, -Infinity, "0.5", null]) {
  check("non-finite or nonnumeric evaluated margin fails: " + String(margin), () => {
    const result = validate(passingPreset(), {}, { engine: { ...E, workload: () => ({ margin }) }, engineId: "synthetic-engine" });
    rejected(result, /^preset 0: evaluated margin must be finite$/);
  });
}
check("engine evaluation exceptions fail closed", () => {
  rejected(validate(passingPreset(), {}, {
    engine: { ...E, workload: () => { throw new Error("synthetic refusal"); } }, engineId: "synthetic-engine",
  }), /^preset 0: synthetic refusal$/);
});
check("changed evaluated engine cannot reuse a decision even at the same reading", () => {
  const result = validate(preset(), { decisions: [decision()] }, { engine: E, engineId: "synthetic-new-engine" });
  assert.equal(result.ok, false);
  assert.equal(result.readings[0].status, "undecided");
});
check("new evaluated reading cannot reuse a decision even under the same engine identity", () => {
  const engineId = undecided.readings[0].binding.evaluatedEngine;
  assert.equal(validate(preset(), { decisions: [decision()] }, {
    engine: { ...E, workload: state => ({ margin: E.workload(state).margin + 0.01 }) }, engineId,
  }).ok, false);
});
check("displayed model and traffic do not change authored evaluation", () => {
  const result = validate(preset(), {
    displayedModel: "custom", displayedTraffic: { mode: "custom", ioRatio: 1000, cacheHit: 0 },
    displayedReading: 99,
  });
  assert.deepEqual(result, undecided);
});
check("every reading is checked; an acknowledgement covers only its exact preset", () => {
  const other = preset(); other.id = "second-synthetic-estimate";
  const result = validate(preset(), { presets: [preset(), other], decisions: [decision()] });
  assert.equal(result.ok, false);
  assert.deepEqual(result.readings.map(r => r.status), ["acknowledged", "undecided"]);
});
check("missing/empty reading lists and malformed decision lists fail", () => {
  for (const presets of [undefined, null, {}, []]) {
    rejected(validate(passingPreset(), { presets }), /^presets must be a nonempty authored-reading list$/);
  }
  rejected(validate(passingPreset(), { presets: [null] }), /^preset 0: require a unique preset identity$/);
  const duplicate = passingPreset();
  const result = validate(duplicate, { presets: [duplicate, structuredClone(duplicate)] });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["preset 1: require a unique preset identity"]);
  assert.equal(result.readings[0].status, "within-tolerance");
  for (const decisions of [null, {}]) {
    rejected(validate(passingPreset(), { decisions }), /^decisions must be a list$/);
  }
  invalidDecision(validate(passingPreset(), { decisions: [null] }));
  rejected(validate(passingPreset(), { evaluatedAt: "invalid" }), /^evaluatedAt must be a valid YYYY-MM-DD date$/);
});
check("validation does not mutate caller records", () => {
  const records = { ...input(), decisions: [decision()] };
  const before = structuredClone(records); validateAuthoredReadings(records);
  assert.deepEqual(records, before);
});
check("CLI reads only an explicit synthetic input, returns nonzero for drift and zero for acknowledgement", () => {
  const dir = mkdtempSync(join(tmpdir(), "authored-reading-drift-"));
  try {
    const path = join(dir, "fixture.json");
    writeFileSync(path, JSON.stringify(input()));
    const failed = runCli([path]);
    assert.equal(failed.exitCode, 1);
    const report = failed.report; assert.equal(report.ok, false);
    const d = { ...decision(), binding: report.readings[0].binding };
    writeFileSync(path, JSON.stringify({ ...input(), decisions: [d] }));
    const passed = runCli([path]);
    assert.equal(passed.report.ok, true); assert.equal(passed.exitCode, 0);
    writeFileSync(path, "{invalid-json");
    const invalid = runCli([path]);
    assert.equal(invalid.exitCode, 1); assert.equal(invalid.report.ok, false);
    assert.equal(runCli([]).exitCode, 1);
    assert.equal(runCli([path, path]).exitCode, 1);
    assert.equal(runCli([join(dir, "missing.json")]).exitCode, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

console.log(failures ? `${failures}/${checks} FAIL` : `ALL PASS (${checks} checks)`);
process.exitCode = failures ? 1 : 0;
