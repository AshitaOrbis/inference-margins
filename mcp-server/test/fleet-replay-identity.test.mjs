/* bq-2929: real MCP handler -> codec -> production browser loader.
   The loader and downgrade routines execute unchanged in a VM with inert DOM/render
   adapters. No browser process, socket, localStorage write or network is needed. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { connectInMemory, engine as E, sc } from "./harness.mjs";

const require = createRequire(import.meta.url);
const CF = require("../../site/custom-fleets.js");
const app = readFileSync(new URL("../../site/app.js", import.meta.url), "utf8");
const fixtures = JSON.parse(readFileSync(new URL("./fixtures-im-arc.json", import.meta.url), "utf8"));
const model = id => E.MODELS.find(row => row.id === id);
const perspective = id => E.PERSPECTIVES.find(row => row.id === id);
const section = (donorKey = "h800", usdPerHr = 50) => ({
  ...structuredClone(fixtures.fleet_sections_call.sections[0]),
  label: "Custom rental section", sharePct: 100,
  rent: { mode: "flat", usdPerHr },
  legs: [{ donorKey, label: donorKey, sharePct: 100, overrides: {}, family: CF.donorFamily(donorKey) }],
});
const tokenFrom = output => new URL(output.share_url).searchParams.get("s");
const rawToken = (schema, payload) => schema + "." + Buffer.from(JSON.stringify(payload)).toString("base64");

function sourceBetween(start, end) {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `production source boundaries: ${start}`);
  return app.slice(from, to);
}

function node() {
  return {
    value: "", textContent: "", disabled: false, children: [],
    querySelector(selector) {
      const value = /value="([^"]+)"/.exec(selector)?.[1];
      return this.children.find(child => child.value === value) ?? null;
    },
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { this.children.push(...children); },
  };
}

function loadInBrowser(token) {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id);
  };
  get("model-preset").value = "opus";
  get("persp-preset").value = "median";
  const source = {
    saved: Object.create(null), ephemeral: null,
    resolve(id) { return this.ephemeral?.id === id ? this.ephemeral : this.saved[id] ?? null; },
    ids() { return this.ephemeral ? [this.ephemeral.id] : []; },
    setEphemeral(fleet) { this.ephemeral = fleet; },
  };
  const context = vm.createContext({
    ...E, structuredClone, URLSearchParams,
    $: get, document: { createElement: () => node() },
    location: { search: "?s=" + encodeURIComponent(token) },
    S: E.applyPresetSettings(model("opus"), perspective("median"), { mode: "native" }),
    TRAFFIC: { mode: "native", profileId: null },
    FLEET_ID: "preset", TOTAL_CASE_ID: "custom", LAST_APPLIED_MODEL: null,
    MODIFIED_FROM: null, EXPLORATION_ORIGIN: null, activeCorrection: null,
    ASTRA_LINK: null, ASTRA_LINK_NOTE: null, INTERLOCK: "FREE", INTERLOCK_NOTE: "", UNLOCK_ARMED: false,
    MAX_SHARED_TOKEN_CHARS: 4000,
    customFleetSource: () => source,
    isCustomFleetId: id => source.resolve(id) !== null,
    validateCustomFleet: CF.validateCustomFleet,
    clearPendingDowngrade() {}, astraLinkFor: () => null,
    hideEpochDeprecationNotice() {}, clearActiveCorrection() {},
    explainGuardBeforeMutation: () => true, captureModifiedTrendBaseline() {},
    renderDossier() {}, renderModelDossier() {}, refreshTrafficSelect() {},
    appendEffectiveTrafficLine() {}, explorationRestoreBtn: () => node(),
    currentOriginName: value => value, v5DriftNote: () => "",
    showRejectedLinkNotice(reason) { throw new Error("unexpected rejected link: " + reason); },
    showEpochDeprecationNotice() { throw new Error("unexpected deprecated link"); },
    applyPreset() { throw new Error("unexpected default substitution"); },
    identitySummary: () => get("persp-preset").value,
    showSharedLinkBanner() {},
  });
  vm.runInContext([
    sourceBetween("function isNamedFleetId(", "function presetStackOwnsBlend("),
    sourceBetween("function presetStackOwnsBlend(", "function initTotalCaseFor("),
    sourceBetween("const currentModel =", "function appEngineContext("),
    sourceBetween("function loadScenarioFromURL()", "\nlet FORCE_EXPLORATORY ="),
    sourceBetween("function downgradeReplayToModified(", "/* Range-exploration identity exit"),
    sourceBetween("function downgradeExplorationToModified(", "function explorationRestoreBtn("),
  ].join("\n"), context);
  E.registerCustomFleetSource(source);
  try {
    assert.equal(vm.runInContext("loadScenarioFromURL()", context, { timeout: 10000 }), true);
    const tr = vm.runInContext("resolvedTraffic()", context);
    const m = model(get("model-preset").value);
    const p = perspective(get("persp-preset").value);
    const fleet = source.resolve(context.FLEET_ID);
    const workload = E.workload(context.S, undefined,
      E.makeScenarioContext(m, tr, context.S.customDonor, p?.kind, p?.id),
      fleet ? { customFleet: fleet } : undefined);
    const reminted = E.encodeScenario(context.S, m.id, get("persp-preset").value, tr,
      context.EXPLORATION_ORIGIN?.id ?? context.MODIFIED_FROM,
      { fleet: context.FLEET_ID, totalCase: context.TOTAL_CASE_ID },
      fleet ? { customFleet: fleet } : undefined);
    return { perspective: get("persp-preset").value, traffic: tr,
      selectorLabel: get("persp-preset").children.find(child => child.value === get("persp-preset").value)?.textContent,
      fleetId: context.FLEET_ID, fleet, workload, reminted: E.decodeScenario(reminted),
      note: get("preset-note").textContent,
      modifiedFrom: context.MODIFIED_FROM, explorationOrigin: context.EXPLORATION_ORIGIN };
  } finally {
    E.registerCustomFleetSource(CF.CF_RUNTIME);
  }
}

function craftedFleetLink(modelId, perspectiveId, fleetShape, schema = "v7") {
  const m = model(modelId), p = perspective(perspectiveId);
  const state = E.applyPresetSettings(m, p, { mode: "native" });
  const traffic = E.resolveTraffic(m, p, { mode: "native" });
  const token = E.encodeScenario(state, m.id, p.id, traffic, null,
    { fleet: "preset", totalCase: "custom" });
  const payload = JSON.parse(Buffer.from(token.slice(3), "base64").toString("utf8"));
  assert.deepEqual(Object.keys(payload), ["_meta"], "attack must have no numeric diff");
  payload._meta.fleet = fleetShape;
  payload._meta.schema = schema;
  return rawToken(schema, payload);
}

const v7Fleet = { id: "cf:forged01", custom: { name: "Shared custom fleet", clonedFrom: null,
  sections: [section()] } };
const v6Fleet = { id: "cf:forged02", custom: { name: "Shared legacy fleet", clonedFrom: null,
  legs: [{ donorKey: "h800", label: "H800", sharePct: 100, overrides: { kwhPerKwh: 0.25 },
    family: CF.donorFamily("h800"), basisDeclared: "inherit" }] } };
const h = await connectInMemory();
test.after(async () => { await h.close(); });

for (const [modelId, perspectiveId, expectedKind, expectedSelector] of [
  ["dsv4", "dive", "scenario", "__modified"],
  ["opus", "x90-v1", "exploration", "__modified-exploration"],
]) {
  test(`MCP ${modelId}/${perspectiveId}: custom sections lose clean identity and retain economics`, async () => {
    const result = await h.call("run_fleet_sections", { model: modelId, perspective: perspectiveId,
      sections: [section()] });
    assert.equal(result.isError, undefined);
    const output = sc(result), decoded = E.decodeScenario(tokenFrom(output));
    assert.ok(decoded, "tool must mint a decodable token");
    assert.equal(decoded._meta.persp, null, "custom fleet cannot keep a clean perspective");
    assert.deepEqual(decoded._meta.modified, { kind: expectedKind,
      from: expectedKind === "exploration" ? perspectiveId : perspective(perspectiveId).name });
    assert.equal(decoded._meta.explore, undefined);
    assert.equal(decoded._meta.traffic.mode, "custom");
    assert.equal(decoded._meta.traffic.profileId, null);
    const loaded = loadInBrowser(tokenFrom(output));
    assert.equal(loaded.perspective, expectedSelector);
    assert.equal(loaded.fleetId, "cf:mcpfleet");
    assert.equal(loaded.traffic.locked, false);
    assert.equal(Math.round(loaded.workload.margin * 1e8) / 1e6, output.blended.margin.mid);
    assert.equal(Math.round(loaded.workload.costMix * 1e6) / 1e6, output.blended.cost_per_mtok.mid);
    assert.equal(loaded.reminted._meta.modified.kind, expectedKind);
    assert.match(output.sentence, expectedKind === "scenario" ? /MODIFIED SCENARIO/ : /MODIFIED RANGE EXPLORATION/);
  });
}

for (const [schema, fleetShape] of [["v7", v7Fleet], ["v6", v6Fleet]]) {
  for (const [modelId, perspectiveId, expectedSelector] of [
    ["dsv4", "dive", "__modified"], ["opus", "x90-v1", "__modified-exploration"],
  ]) {
    test(`${schema} metadata-only ${modelId}/${perspectiveId} fleet edit downgrades in the real URL loader`, () => {
      const token = craftedFleetLink(modelId, perspectiveId, fleetShape, schema);
      const decoded = E.decodeScenario(token);
      assert.ok(decoded, "valid old fleet link remains recoverable");
      assert.deepEqual(Object.keys(decoded).filter(key => key !== "_meta"), []);
      assert.equal(E.overlayDivergesFromReplay(model(modelId), perspective(perspectiveId), {}), false,
        "numeric-only predicate cannot detect this case");
      const loaded = loadInBrowser(token);
      assert.equal(loaded.perspective, expectedSelector, "fleet metadata must exit clean attribution");
      assert.equal(loaded.fleetId, fleetShape.id);
      assert.equal(loaded.traffic.locked, false);
      assert.equal(loaded.reminted._meta.persp, null);
      assert.equal(loaded.reminted._meta.traffic.mode, "custom");
      assert.match(loaded.selectorLabel, /modified.*no longer/);
    });
  }
}

/* bq-8201: "custom" names no fleet (fleetBaselineBlend returns null), so a link that carries it
   and no numeric diff computes the route's own numbers and keeps the route's identity; the
   page's v5 route links (tests/run-app-tests.sh sections 8 and the dive-x-gemini chip) are
   this shape. A blend that rides the diff under "custom" still exits, through the numeric checks. */
for (const [modelId, perspectiveId] of [["dsv4", "dive"], ["opus", "x90-v1"], ["gemini", "dive"]]) {
  test(`v5 metadata-only "custom" fleet id keeps ${modelId}/${perspectiveId} identity and economics`, () => {
    const m = model(modelId), p = perspective(perspectiveId);
    const state = E.applyPresetSettings(m, p, { mode: "native" });
    const loaded = loadInBrowser(craftedFleetLink(modelId, perspectiveId, { id: "custom" }, "v5"));
    assert.equal(loaded.perspective, perspectiveId);
    assert.equal(loaded.fleetId, "custom");
    assert.equal(loaded.reminted._meta.modified, undefined);
    assert.equal(loaded.reminted._meta.persp, perspectiveId);
    assert.equal(loaded.workload.margin, E.workload(state).margin);
  });
}

for (const [modelId, perspectiveId, expectedSelector] of [
  ["dsv4", "dive", "__modified"], ["opus", "x90-v1", "__modified-exploration"],
]) {
  test(`v5 "custom" fleet id with a divergent blend still downgrades ${modelId}/${perspectiveId}`, () => {
    const m = model(modelId), p = perspective(perspectiveId);
    const state = E.applyPresetSettings(m, p, { mode: "native" });
    const keys = Object.keys(state.blend);
    const top = keys.reduce((a, b) => (state.blend[b] > state.blend[a] ? b : a));
    const other = E.HW_ORDER.find(k => k !== top);
    const blend = Object.fromEntries(E.HW_ORDER.map(k => [k, k === other ? 100 : 0]));
    const payload = JSON.parse(Buffer.from(
      craftedFleetLink(modelId, perspectiveId, { id: "custom" }, "v5").slice(3), "base64").toString("utf8"));
    payload.blend = blend;
    const loaded = loadInBrowser(rawToken("v5", payload));
    assert.equal(loaded.perspective, expectedSelector);
    assert.equal(loaded.reminted._meta.persp, null);
  });
}

test("MCP dc_rows also removes exploration route attribution", async () => {
  const output = sc(await h.call("run_fleet_sections", { model: "opus", perspective: "x90-v1",
    dc_rows: ["anthropic-rainier-trainium", "anthropic-tpu-commitment"], fill: "generic-us" }));
  const decoded = E.decodeScenario(tokenFrom(output));
  assert.deepEqual(decoded._meta.modified, { kind: "exploration", from: "x90-v1" });
  assert.equal(loadInBrowser(tokenFrom(output)).perspective, "__modified-exploration");
});

test("MCP ordinary lens and documented dive fallback retain their clean identities", async () => {
  for (const perspectiveId of ["median", "dive"]) {
    const result = await h.call("run_fleet_sections", { model: "opus", perspective: perspectiveId,
      sections: [section("h100", 10)] });
    assert.equal(result.isError, undefined);
    const output = sc(result), decoded = E.decodeScenario(tokenFrom(output));
    assert.equal(decoded._meta.persp, perspectiveId);
    assert.equal(decoded._meta.modified, undefined);
    assert.equal(loadInBrowser(tokenFrom(output)).perspective, perspectiveId);
  }
});

test("clean published replay and untouched exploration default fleet stay clean", () => {
  for (const [modelId, perspectiveId, fleetId] of [
    ["dsv4", "dive", "preset"], ["grok", "xaicash", "preset"],
    ["opus", "x90-v1", "preset"], ["opus", "x90-v1", E.DEFAULT_FLEET_ID],
  ]) {
    const m = model(modelId), p = perspective(perspectiveId);
    const state = E.applyPresetSettings(m, p, { mode: "native" });
    const traffic = E.resolveTraffic(m, p, { mode: "native" });
    const token = E.encodeScenario(state, m.id, p.id, traffic, null,
      { fleet: fleetId, totalCase: "custom" });
    const loaded = loadInBrowser(token);
    assert.equal(loaded.perspective, perspectiveId);
    assert.equal(loaded.reminted._meta.modified, undefined);
    assert.equal(loaded.workload.margin, E.workload(state).margin);
  }
});

test("non-default named fleet also exits exploration identity", () => {
  const namedId = Object.keys(E.FLEETS).find(id => id !== E.DEFAULT_FLEET_ID && E.FLEETS[id].models.includes("opus"));
  assert.ok(namedId, "named fleet control must exist");
  const loaded = loadInBrowser(craftedFleetLink("opus", "x90-v1", { id: namedId }, "v6"));
  assert.equal(loaded.perspective, "__modified-exploration");
  assert.equal(loaded.fleetId, namedId);
});
