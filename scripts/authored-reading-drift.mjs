// Read-only authored-scope drift validation; no implied tolerance or decisions.
// Run: node scripts/authored-reading-drift.mjs explicit-input.json
// Registry check: node scripts/authored-reading-drift.mjs --registry explicit-policy.json
// Input: {presets: [authored presets], tolerancePoints, decisions?: [], evaluatedAt?: "YYYY-MM-DD"}.
// Each decision is {id, date, reason, binding}; binding must equal the reported binding.
// A report is an evaluation, not authorization to manufacture an acceptance decision.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const E = require("../site/engine.js");
// The audited local computation source closure, including the lazily loaded roofline.
const engineFiles = ["engine.js", "engine-data-v22.js", "engine-data-dc-v1.js",
  "engine-roofline-v22.js", "custom-fleets.js"];
const hash = createHash("sha256");
for (const name of engineFiles) {
  hash.update(name + "\0"); hash.update(readFileSync(new URL("../site/" + name, import.meta.url)));
  hash.update("\0");
}
const engineIdentity = "sha256:" + hash.digest("hex");

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim().length > 0;
function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
// Sort object keys, preserving array order and refusing values JSON would silently lose.
function canonical(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + Array.from(value, canonical).join(",") + "]";
  if (object(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  }
  throw new Error("records must contain only finite JSON values");
}

// The optional engine adapter/identity is for synthetic tests. Normal calls fingerprint
// the local engine source closure; no displayed selection is accepted as evaluation scope.
export function validateAuthoredReadings(input, { engine = E, engineId = engineIdentity } = {}) {
  const errors = [], readings = [];
  const result = () => ({ ok: errors.length === 0, errors, readings });
  if (!object(input)) { errors.push("input must be an object"); return result(); }
  const { presets, tolerancePoints, decisions = [], evaluatedAt = new Date().toISOString().slice(0, 10) } = input;
  if (!Number.isFinite(tolerancePoints) || tolerancePoints < 0) errors.push("declare a finite nonnegative tolerancePoints");
  if (!Array.isArray(presets) || !presets.length) errors.push("presets must be a nonempty authored-reading list");
  if (!Array.isArray(decisions)) errors.push("decisions must be a list");
  if (!date(evaluatedAt)) errors.push("evaluatedAt must be a valid YYYY-MM-DD date");
  if (!text(engineId)) errors.push("evaluated engine identity is required");
  if (errors.length) return result();

  const validDecisions = [], decisionIds = new Set();
  for (const [i, d] of decisions.entries()) {
    try {
      if (!object(d) || !text(d.id) || !text(d.reason) || !date(d.date)
          || d.date > evaluatedAt || !object(d.binding) || decisionIds.has(d.id)) {
        throw new Error("require unique id, reason, binding and a valid nonfuture date");
      }
      validDecisions.push({ ...d, canonicalBinding: canonical(d.binding) });
      decisionIds.add(d.id);
    } catch (error) { errors.push("decision " + i + ": " + error.message); }
  }

  const presetIds = new Set();
  for (const [i, p] of presets.entries()) {
    try {
      if (!object(p) || !text(p.id) || presetIds.has(p.id)) throw new Error("require a unique preset identity");
      presetIds.add(p.id);
      const aa = p.statedReading && p.statedReading.authoredAgainst;
      if (!object(aa) || !date(aa.date) || aa.date > evaluatedAt || !text(aa.engine)
          || !text(aa.model) || !text(aa.profileId) || !Number.isFinite(aa.computed)) {
        throw new Error("require authoredAgainst date, engine, model, profileId and finite computed reading");
      }
      if (!object(p.set) || !["lens", "replay", "exploration"].includes(p.kind)) {
        throw new Error("require preset settings and a known preset kind");
      }
      canonical(p);
      const model = engine.MODELS.find(m => m.id === aa.model);
      const profile = engine.TRAFFIC_PROFILES.find(t => t.id === aa.profileId);
      if (!model || !profile) throw new Error("unknown authored model or traffic profile");
      const selection = { mode: "explicit", profileId: aa.profileId };
      const traffic = engine.resolveTraffic(model, p, selection);
      if (traffic.profileId !== aa.profileId || traffic.ioRatio !== profile.ioRatio || traffic.cacheHit !== profile.cacheHit) {
        throw new Error("resolved traffic differs from the authored profile");
      }
      const state = engine.applyPresetSettings(model, p, selection);
      const rejected = engine.sanitizeScenarioDiff(p.set, null, state).rejected;
      if (p.trendBaseline !== undefined) {
        rejected.push(...engine.sanitizeScenarioDiff({ trendMonths: p.trendBaseline }, null, state).rejected);
      }
      if (rejected.length) throw new Error("invalid preset settings: " + rejected.join("; "));
      canonical(state);
      const margin = engine.workload(state).margin;
      if (!Number.isFinite(margin)) throw new Error("evaluated margin must be finite");
      const computed = margin * 100;
      const driftPoints = Math.abs(computed - aa.computed);
      if (!Number.isFinite(computed) || !Number.isFinite(driftPoints)) throw new Error("evaluated reading and drift must be finite");
      const binding = structuredClone({
        presetId: p.id, authoredAgainst: aa,
        presetSettings: { kind: p.kind, set: p.set, trendBaseline: p.trendBaseline ?? null },
        evaluatedSettings: state, evaluatedEngine: engineId, evaluatedReading: computed,
      });
      const bindingKey = canonical(binding);
      const acknowledgement = validDecisions.find(d => d.date >= aa.date && d.canonicalBinding === bindingKey);
      const status = driftPoints <= tolerancePoints ? "within-tolerance" : acknowledgement ? "acknowledged" : "undecided";
      readings.push({ presetId: p.id, computed, driftPoints, status, binding,
        ...(status === "acknowledged" ? { decisionId: acknowledgement.id } : {}) });
      if (status === "undecided") errors.push(p.id + ": drift exceeds tolerance without a matching dated decision");
    } catch (error) { errors.push("preset " + i + ": " + error.message); }
  }
  return result();
}

// Policy supplies no preset list or clock: a release check must cover the current registry.
// The engine/clock seam is for synthetic tests, just as in validateAuthoredReadings above.
export function validateRegistryAuthoredReadings(policy, {
  engine = E, engineId = engineIdentity, evaluatedAt = new Date().toISOString().slice(0, 10),
} = {}) {
  if (!object(policy) || Object.keys(policy).some(k => !["tolerancePoints", "decisions"].includes(k))) {
    return { ok: false, errors: ["registry policy accepts only tolerancePoints and decisions"], readings: [] };
  }
  if (!Array.isArray(engine.PERSPECTIVES)) {
    return { ok: false, errors: ["engine must expose the current PERSPECTIVES registry"], readings: [] };
  }
  // A present but malformed dated record must reach validation, never disappear from coverage.
  const presets = engine.PERSPECTIVES.filter(p => p?.statedReading && Object.hasOwn(p.statedReading, "authoredAgainst"));
  return validateAuthoredReadings({ ...policy, presets, evaluatedAt }, { engine, engineId });
}

export function runCli(args) {
  let report;
  const registryMode = args.length === 2 && args[0] === "--registry";
  if (!registryMode && (args.length !== 1 || args[0].startsWith("--"))) {
    report = { ok: false, errors: ["usage: node scripts/authored-reading-drift.mjs explicit-input.json | --registry explicit-policy.json"], readings: [] };
  } else {
    try {
      const input = JSON.parse(readFileSync(args[registryMode ? 1 : 0], "utf8"));
      report = registryMode ? validateRegistryAuthoredReadings(input) : validateAuthoredReadings(input);
    }
    catch { report = { ok: false, errors: ["unable to read or parse input JSON"], readings: [] }; }
  }
  return { report, exitCode: report.ok ? 0 : 1 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { report, exitCode } = runCli(process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = exitCode;
}
