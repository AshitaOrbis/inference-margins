// Quoted estimate receipts must survive a skim with both explainers closed.
// Run: node tests/estimate-face-assumptions.test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parse, publishedText, stripInert } from "./inert-filter.mjs";
const require = createRequire(import.meta.url);
const E = require("../site/engine.js");
const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
let failures = 0;
const assert = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
  if (!cond) failures++;
};
// publishedText includes disclosures by policy; this guard checks a skim with every one closed.
function faceSource(source) {
  const cuts = [];
  function visit(node) {
    const summary = node.name === "details"
      ? node.children.find(child => child.name === "summary") : null;
    for (const child of node.children || []) {
      if (node.name === "details" && child !== summary) cuts.push([child.start, child.end]);
      else visit(child);
    }
  }
  visit(parse(source));
  let visible = "", at = 0;
  for (const [start, end] of cuts) {
    visible += source.slice(at, start);
    at = end;
  }
  return stripInert(visible + source.slice(at));
}
const faceText = source => publishedText(faceSource(source));
assert("closed expanders keep only their first direct summary",
  faceText('<p>Face</p><details><summary>Summary</summary><p>Hidden</p></details>') === "Face Summary");
assert("all expanders are treated as closed, including nested and initially open ones",
  faceText('<DETAILS open><summary>Outer</summary><details><summary>Inner</summary>Hidden</details></DETAILS>') === "Outer");
assert("a later summary cannot satisfy face checks",
  faceText('<details><summary>First</summary><summary>Hidden</summary></details>') === "First");
function cardFaces(source) {
  return [...faceSource(source).matchAll(/<article class="est-card">([\s\S]*?)<\/article>/g)]
    .map(card => publishedText(card[1]));
}
assert("a closed ancestor hides its estimate article even with a visible headline",
  cardFaces('<details><summary>Headline · Billing: list</summary><article class="est-card">Scenario</article></details>').length === 0);
assert("nested closed ancestors hide an article in an inner summary",
  cardFaces('<details><summary>Headline</summary><details><summary><article class="est-card">Scenario</article></summary></details></details>').length === 0);
assert("an article in the first visible summary keeps its face",
  cardFaces('<details><summary><article class="est-card">Scenario</article></summary>Hidden</details>')[0] === "Scenario");
assert("a hidden ancestor cannot satisfy face checks",
  cardFaces('<div hidden><article class="est-card">Scenario</article></div>').length === 0);
const wrapped = html.replace(/<article class="est-card">[\s\S]*?<\/article>/g,
  card => `<details><summary>${card.match(/<h4[\s\S]*?<p class="est-basis">[^<]*<\/p>/)[0]}</summary>${card}</details>`);
assert("wrapping both complete cards with visible headlines and billing is rejected",
  wrapped !== html && cardFaces(wrapped).length === 0);
const faces = cardFaces(html);
const cards = [...html.matchAll(/<article class="est-card">([\s\S]*?)<\/article>/g)];
assert("both quoted estimate cards are present", cards.length === 2 && faces.length === 2);
const names = { h100: "H100", h200: "H200", gb200: "GB200", gb300: "GB300", tpu7: "TPU v7" };
for (const [i, id] of ["gptpro-r3", "fable-r3"].entries()) {
  const card = cards[i]?.[1] || "";
  const face = faces[i] || "";
  const hidden = card.replace(/(<p class="est-basis">(?:Quoted at the effective price: )?<strong>Scenario,[\s\S]*?Included fleet[\s\S]*?<\/p>)/,
    "<details><summary>Assumptions</summary>$1</details>");
  assert(`${id}: wrapping all three receipt paragraphs is rejected`,
    hidden !== card && !faceText(hidden).includes("Scenario, not observed economics"));
  const model = E.MODELS.find(m => m.id === "opus");
  const preset = E.PERSPECTIVES.find(p => p.id === id);
  const state = E.applyPresetSettings(model, preset, { mode: "explicit", profileId: "reference" });
  const wl = E.workload(state);
  const basis = E.displayedProcurementBasis(preset, model, wl);
  assert(`${id}: scenario qualification on the face`, face.includes("Scenario, not observed economics"));
  assert(`${id}: assumed active size on the face`, face.includes(`assumes ~${state.active}B active`));
  assert(`${id}: unvalidated flagship throughput transfer on the face`, face.includes("unvalidated flagship throughput transfer"));
  assert(`${id}: analyst-set cache-serving cost on the face`, face.includes(`cache-read serving cost ${state.cacheCost}% of fresh prefill (assumed)`));
  assert(`${id}: resolved midpoint lead on the face`, face.includes(`Assumed algorithmic lead: ${state.trendMonths} ${state.trendMonths === 1 ? "month" : "months"}`));
  const billing = state.batchShare === 0 && state.discount === 0 ? "undiscounted list price"
    : `modeled effective price (Batch share ${state.batchShare}% · negotiated discount ${state.discount}%)`;
  assert(`${id}: resolved billing basis on the face`, face.includes(`Billing: ${billing}`));
  assert(`${id}: resolved cost basis on the face`, face.includes(`Cost basis: ${basis.name}`));
  const included = wl.fleetRenderable.legStatuses.filter(l => l.renderableUnderPolicy).map(l => l.hwKey);
  const weights = E.blendWeights(state);
  const total = included.reduce((sum, key) => sum + weights[key], 0);
  const fleet = included.map(key => `${names[key]} ${Number((weights[key] / total * 100).toFixed(2))}%`).join(", ");
  assert(`${id}: included normalized fleet on the face`, face.includes(`Included fleet (normalized token weights): ${fleet}`));
}
const inputClaim = html.match(/<li><strong>Most of the modeled cost is on the input side[\s\S]*?<\/li>/)?.[0] || "";
assert("72.42% stays scoped to the public-data scenario, not production or every estimator",
  /72\.42%/.test(inputClaim) && /public-data scenario's settings/.test(inputClaim)
  && /not measured production telemetry or the share in every estimate's fleet/.test(inputClaim));
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert("standing suite runs the estimate-face guard",
  packageJson.scripts.test.split(" && ").includes("node tests/estimate-face-assumptions.test.mjs"));
console.log(failures ? `\n${failures} ESTIMATE-FACE FAILURE(S)` : "\nALL ESTIMATE-FACE ASSUMPTION CHECKS PASS");
process.exit(failures ? 1 : 0);
