/* Re-mint the v2.2 traffic-contract baseline for the fleet rule, IN PLACE and KEY-FOR-KEY.
   Run from the repository root: node tests/remint-baseline-fleet-rule-2026-11-24.mjs

   THE EVENT (2026-11-24): the owner chose option A — "the rule covers every blend the site itself
   wrote; a published source's blend and the named fleets stay as declared, with a note". His July rule
   (an accelerator that cannot serve the model does not belong in the default) used to bind only the
   registry default fleet; it now binds every blend the site wrote itself: a model's own blend, a
   model's dive block, the site's own estimates that carry a blend, and the DEFAULTS blend of a model
   no registry fleet covers.

   THE CORRECTION (2026-11-26): "cannot serve" now means the accelerator cannot hold the model's weights
   plus one full-length request at any registered width, at the model's canonical native-traffic anchor
   (the capacity solve types such a leg infeasible). The 2026-11-24 build tested renderable-under-policy
   instead — the hardware row's DECLARED batch must fit at peak context — which zeroed legs that hold the
   model (Grok 4.5's H100/H200/GB200, GLM 5.2's Ascend, GLM-4.7's three). A capped leg now stays, priced
   at the batch it can hold. At every pair this fixture holds (each model at its own default size) no
   leg is left out, so the re-mint must reproduce tests/fixtures-baseline-v22-pre-fleet-rule.json
   key-for-key: this script COUNTS the pairs that differ from that archive and prints them, and
   tests/traffic-contract.test.mjs asserts the count is 0.

   Same scope discipline as tests/remint-baseline-vetting-2026-09-20.mjs, whose pair computation this
   script repeats verbatim: only the keys the fixture already holds are recomputed, so the fixture's
   scope is byte-identical and the only thing that can differ is a value the engine now returns
   differently. Unlike that script, this one writes a plain-English note (the fixture is mirrored
   under site/, where no internal process reference may appear). */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const E = require("../site/engine.js");
const fixture = require("./fixtures-baseline-v22.json");
const PRE_RULE = require("./fixtures-baseline-v22-pre-fleet-rule.json");
const round = (v, digits) => Number.isFinite(v) ? Number(v.toFixed(digits)) : null;

let moved = 0;
const differFromPreRule = [];
for (const key of Object.keys(fixture.pairs)) {
  const [mid, pid] = key.split("|");
  const m = E.MODELS.find(x => x.id === mid), p = E.PERSPECTIVES.find(x => x.id === pid);
  if (!m || !p) throw new Error(`fixture key ${key} has no live model/perspective`);
  const s = E.applyPresetSettings(m, p, { mode: "native" });
  const w = E.workload(s);
  const next = {
    ioRatio: s.ioRatio, cacheHit: s.cacheHit, util: s.util, precision: s.precision,
    priceIn: s.priceIn, priceOut: s.priceOut, cacheReadMult: s.cacheReadMult,
    blend: s.blend, interact: s.interact, rentMult: s.rentMult,
    margin: round(w.margin * 100, 4), cOut: round(w.cOut, 5),
    fleetRenderable: (() => { const f = { ...w.fleetRenderable }; delete f.sections; return f; })(),
  };
  if (JSON.stringify(next) !== JSON.stringify(fixture.pairs[key])) moved += 1;
  if (JSON.stringify(next) !== JSON.stringify(PRE_RULE.pairs[key])) differFromPreRule.push(key);
  fixture.pairs[key] = next;
}
fixture.engine = E.ENGINE_REVISION;
const NOTE = " Re-minted on 2026-11-26 for the fleet rule: an accelerator is left out of a blend the site"
  + " itself wrote only when it cannot hold the model's weights plus one full-length request at the model's"
  + " native-traffic anchor; one that holds the model at a smaller batch than declared stays, priced at the"
  + " batch it can hold. A published source's blend and the named fleets stay as declared. Key-for-key"
  + " re-mint; at every pair here nothing is left out, so every pair equals"
  + " tests/fixtures-baseline-v22-pre-fleet-rule.json, asserted in tests/traffic-contract.test.mjs.";
fixture.note = fixture.note.replace(/ Re-minted on 2026-11-2[46] for the fleet rule[\s\S]*$/, "") + NOTE;
const body = JSON.stringify(fixture, null, 1) + "\n";
for (const rel of ["fixtures-baseline-v22.json", "../site/tests/fixtures-baseline-v22.json"])
  writeFileSync(fileURLToPath(new URL(rel, import.meta.url)), body);
console.log(`re-minted ${Object.keys(fixture.pairs).length} pairs in place; ${moved} moved against the fixture it replaced; ${differFromPreRule.length} differ from the pre-rule archive${differFromPreRule.length ? ": " + differFromPreRule.join(", ") : ""}`);
