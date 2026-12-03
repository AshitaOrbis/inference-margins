/* The fleet rule's test, red-first guard (2026-11-26).
   Run from the repository root: node tests/fleet-rule-holds.test.mjs

   The rule: an accelerator that cannot serve the model goes to zero in the blends the site wrote itself
   (and in the registry default fleet). "Cannot serve" means it cannot hold the model's weights plus one
   full-length request at any registered width, at the model's canonical native-traffic anchor — the
   capacity solve types such a leg infeasible. A CAPPED leg holds the model but fewer full-length requests
   than the hardware row's declared batch (the page's planning operating point, not a serving limit); it
   STAYS at its declared weight and is priced at the batch it can hold.

   This file fails on the rule's 2026-11-24 build, which tested renderableUnderPolicy (the declared batch
   must fit) and so zeroed capped legs — Grok 4.5's H100 at its default 1.5T among them — and passes on the
   corrected test. It reads only exported engine functions, so on the old build it fails by assertion,
   never by a missing name. The last block opens with a control that holds on both: where an accelerator
   truly cannot hold the model, the rule excludes it. */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const E = require("../site/engine.js");

let failures = 0;
const assert = (name, cond, detail = "") => {
  if (cond) console.log("PASS  " + name);
  else { failures += 1; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
};
const M = id => E.MODELS.find(m => m.id === id), P = id => E.PERSPECTIVES.find(p => p.id === id);
const clean = (m, p) => E.applyPresetSettings(m, p, { mode: "native" });
const atTotal = (m, p, totalB) => {
  const s0 = clean(m, p), s = structuredClone(s0);
  s.total = totalB;
  E.registerScenarioContext(s, E.scenarioContext(s0));
  return s;
};
// The leg as the capacity solve sees it at the model's canonical native-traffic anchor.
const anchorLeg = (m, s, hw) => {
  const nat = E.TRAFFIC_PROFILES.find(t => t.id === m.nativeTraffic) || E.TRAFFIC_PROFILES[0];
  const st = Object.assign(structuredClone(s), { ioRatio: nat.ioRatio, cacheHit: nat.cacheHit,
    blend: Object.fromEntries(E.HW_ORDER.map(k => [k, k === hw ? 100 : 0])) });
  return E.feasibility(st, { modelId: m.id, profileId: nat.id, customDonor: s.customDonor }).legs[0];
};
const median = P("median");

// 1. Grok 4.5 at its default 1.5T: H100 is capped but holds the model, and stays at its declared 45.
{
  const grok = M("grok"), s = clean(grok, median), h100 = anchorLeg(grok, s, "h100");
  assert("grok @1.5T: H100 holds the model at the anchor (not infeasible) at a smaller batch than declared (capped, not renderable under policy)",
    h100.infeasible !== true && h100.capped === true && h100.b >= 1 && h100.b < h100.bDeclared
      && h100.renderableUnderPolicy !== true,
    JSON.stringify({ infeasible: h100.infeasible, capped: h100.capped, b: h100.b, bDeclared: h100.bDeclared }));
  const seed = E.presetSeedAt(grok, median, s);
  assert("grok @1.5T: the rule keeps the capped H100 at its DECLARED weight (45) — the seed is the declared blend, nothing excluded",
    seed.blend.h100 === 45 && JSON.stringify(seed.blend) === JSON.stringify(grok.set.blend)
      && JSON.stringify(s.blend) === JSON.stringify(grok.set.blend)
      && !!seed.derivation && seed.derivation.excluded.length === 0,
    JSON.stringify({ blend: seed.blend, excluded: seed.derivation && seed.derivation.excluded.map(x => x.hwKey) }));
  for (const pid of ["dive", "xaicash", "xaiopp"])
    assert(`grok|${pid}: the replay runs on the declared blend, H100 at 45`,
      JSON.stringify(clean(grok, P(pid)).blend) === JSON.stringify(grok.set.blend));
}

// 2. A model whose every leg is capped (GLM-4.7) keeps all of them, and its headline is not withheld.
{
  const glm47 = M("glm47"), s = clean(glm47, median);
  const legs = Object.keys(glm47.set.blend).map(k => [k, anchorLeg(glm47, s, k)]);
  assert("glm47 @355B: all three legs hold the model at the anchor, each capped",
    legs.every(([, l]) => l.infeasible !== true && l.capped === true), JSON.stringify(legs.map(([k, l]) => [k, l.b, l.bDeclared])));
  assert("glm47 @355B: the seed is the declared blend and the headline is NOT withheld",
    JSON.stringify(s.blend) === JSON.stringify(glm47.set.blend)
      && E.presetSeedHeadlineSuppressed(glm47, median, s) === false);
}

// 3. The registry default fleet (Opus) reads the same test: at 5T H100 is capped and stays a member.
{
  const opus = M("opus"), s = atTotal(opus, median, 5000);
  const d = E.deriveDefaultFleetMembership(E.DEFAULT_FLEET_ID, s, E.scenarioContext(s));
  const h100 = anchorLeg(opus, s, "h100");
  assert("opus @5T: H100 is capped at the anchor but holds the model, and the default fleet keeps it at its declared 8",
    h100.infeasible !== true && h100.capped === true
      && !!d && d.members.some(l => l.hwKey === "h100" && l.declaredWeight === 8)
      && d.excluded.every(x => x.ground === "withdrawn"),
    JSON.stringify({ b: h100.b, bDeclared: h100.bDeclared, excluded: d && d.excluded.map(x => x.hwKey) }));
}

// 4. CONTROL (holds on both builds): where an accelerator cannot hold the model, the rule excludes it.
// (On the corrected test H100 alone goes to 0 and the other three keep their declared weights; on the
// 2026-11-24 build every leg was excluded at this size and the declared seed stood, so the seed itself
// is asserted only where the two agree — the exclusion of H100.)
{
  const grok = M("grok"), s = atTotal(grok, median, 11000), h100 = anchorLeg(grok, s, "h100");
  const seed = E.presetSeedAt(grok, median, s);
  assert("control — grok @11T: H100 cannot hold the model (typed infeasible) and the rule excludes it",
    h100.infeasible === true && !!seed.derivation && seed.derivation.excluded.some(x => x.hwKey === "h100"),
    JSON.stringify({ infeasible: h100.infeasible, excluded: seed.derivation && seed.derivation.excluded.map(x => x.hwKey) }));
  const fb = E.fleetBaselineBlend("preset", s, { modelId: "grok", customDonor: s.customDonor, perspId: "median" });
  assert("grok @11T: ...and only H100 — H200, GB200 and GB300 hold the model and keep their declared 5/25/25",
    !!fb && JSON.stringify(fb) === JSON.stringify({ h100: 0, h200: 5, gb200: 25, gb300: 25 }), JSON.stringify(fb));
}

console.log(`\n${failures === 0 ? "ALL FLEET-RULE-HOLDS TESTS PASS" : failures + " FLEET-RULE-HOLDS FAILURE(S)"}`);
process.exit(failures === 0 ? 0 : 1);
