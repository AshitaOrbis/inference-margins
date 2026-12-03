// R2 RELEASE TEST (assembly-notes R-4b: BOTH landing-hero branches implemented and
// tested): drives the real app over CDP — branch B (policy-labeled, the SHIPPED
// default per the adopted choice of 2026-07-23) asserted live;
// branch A (suppress) via the window.__LANDING_HERO_MODE_TEST__ hook (console/
// tests only, never link-encoded). Also covers scenario-surface behavior +
// identity-strip gating, and (C) the range explorer's public-data row after a reset.
// Run: node tests/landing-hero-modes.test.mjs
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const SITE = join(dirname(fileURLToPath(import.meta.url)), "..", "site", "index.html");
let failures = 0;
const assert = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  — " + detail}`);
  if (!cond) failures++;
};
function findChrome() {
  for (const c of ["google-chrome", "chromium", "chromium-browser", "chrome"]) {
    try { return execSync(`command -v ${c}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
  }
  return null;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function pollActivePort(dir, ms = 15000) {
  const f = join(dir, "DevToolsActivePort");
  for (let t = 0; t < ms; t += 100) { if (existsSync(f)) { const p = readFileSync(f, "utf8").split("\n")[0].trim(); if (p) return p; } await sleep(100); }
  throw new Error("no DevToolsActivePort");
}
async function pageTarget(port, ms = 15000) {
  for (let t = 0; t < ms; t += 150) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const pg = list.find(x => x.type === "page" && x.webSocketDebuggerUrl);
      if (pg) return pg.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("no page target");
}
function cdpClient(ws) {
  let id = 0; const pending = new Map();
  ws.addEventListener("message", ev => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id; pending.set(mid, m => m.error ? reject(new Error(method + ": " + JSON.stringify(m.error))) : resolve(m.result));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
const evalExpr = async (send, expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("page eval threw: " + JSON.stringify(r.exceptionDetails));
  return r.result.value;
};

async function runPage(chrome, url, probeExpr, preScript) {
  const userDir = mkdtempSync(join(tmpdir(), "im-hero-cdp-"));
  const proc = spawn(chrome, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-port=0", "--user-data-dir=" + userDir, "about:blank",
  ], { stdio: "ignore" });
  let ws;
  try {
    const port = await pollActivePort(userDir);
    ws = new WebSocket(await pageTarget(port));
    await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
    const send = cdpClient(ws);
    await send("Page.enable");
    if (preScript) await send("Page.addScriptToEvaluateOnNewDocument", { source: preScript });
    await send("Page.navigate", { url });
    for (let t = 0; t < 15000; t += 200) {
      const ready = await evalExpr(send, "typeof updateTiles === 'function' && !!document.getElementById('out-margin')").catch(() => false);
      if (ready) break;
      await sleep(200);
    }
    await sleep(700); // let the debounced first render settle
    return JSON.parse(await evalExpr(send, probeExpr));
  } finally {
    try { ws && ws.close(); } catch {}
    try { proc.kill("SIGKILL"); } catch {}
    try { rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

const PROBE_A = `(() => {
  const r = {};
  const note = () => document.getElementById('out-margin-note').textContent;
  r.mode = LANDING_HERO_MODE;
  r.margin = document.getElementById('out-margin').textContent;
  r.cost = document.getElementById('out-cost').textContent;
  r.price = document.getElementById('out-price').textContent;
  r.suppressed = /HERO SUPPRESSED/.test(note());
  r.bandInNote = /sampled 3-point loaded-bytes policy sensitivity/.test(note());
  const chip = document.getElementById('out-fleet-renderable').textContent;
  r.statusVector = /fleet status — weightCapacity:/.test(chip) && /placementVerified: false/.test(chip);
  r.policyClauseInChip = /loaded-bytes planning policy/.test(chip);
  const strip = document.getElementById('identity-strip').textContent;
  r.stripPolicyLabeled = /policy-labeled scenario output/.test(strip);
  r.stripNotBareCentral = !/central scenario — clean default/.test(strip);
  r.feasWidths = /@ solved width/.test(document.getElementById('out-feas-note').textContent);
  // scenario surface: nudge a field off the preset -> number must render, welded.
  // case 499: the page now OPENS on a named estimate preset, so this half of the probe selects the
  // central scenario first — from here down it runs on exactly the state it ran on before case 499
  // (central + one nudged field, then the 5T derivation). The landing-state assertions above are
  // unchanged and now describe the new opening state, which is the point of the ruling.
  document.getElementById('persp-preset').value = 'median'; applyPreset();
  /* ...and the declared default-fleet identity with it. The page now opens on a preset that OWNS
     its blend, so the app's fleet identity at page open is "preset" (correct for that preset), and
     the existing non-resetting rule in applyIdentitiesAfterPresetApplication does not restore the
     named default when a later selection stops owning the blend. The state this half of the probe
     is about is "central scenario, declared default fleet", so the probe restores that identity
     explicitly — the same state a visitor reaches by picking the default fleet in its selector.
     The rule itself is PRE-EXISTING (it behaves identically on master when a reader selects the
     strategic-partner lens and then returns to the central scenario) and is flagged to the review
     path in the preset-structure delta manifest rather than changed here. */
  FLEET_ID = DEFAULT_FLEET_ID;
  S.util = S.util + 1; renderAll();
  r.afterEditMargin = document.getElementById('out-margin').textContent;
  r.afterEditShows = /≈\\d+%/.test(r.afterEditMargin);
  r.afterEditBand = /sampled 3-point loaded-bytes policy sensitivity/.test(note());
  r.afterEditModified = /MODIFIED/.test(note());
  // Model-size revision: the strict branch is UNREACHABLE on the clean landing at the revised
  // size (nothing is excluded), so the suppressed-hero DOM formatter is probed DIRECTLY
  // against a 5T-derived state — real derivation, real formatter, no reachability claim.
  /* case 499: the page now OPENS on a named estimate preset whose fleet is the preset's own explicit
     blend, so the derived-default membership is not what renders there and the exclusion clause is
     not applicable — welding it anyway would ship a false explanation. The property under test is
     about the DERIVED DEFAULT fleet, so the probe selects the central scenario first and then does
     the 5T derivation exactly as before. Everything after this line is unchanged. */
  /* the fleet rule's corrected test (2026-11-26): the formatter has two cause branches, and they now sit
     at two sizes. At 2.5 T no leg is capped and the only exclusions are the Trainium withdrawals, so the
     MEMBERSHIP EXCLUSION CLAUSE is the cause line; at 5 T H100 holds Opus at a capped batch and STAYS a
     member (it was excluded under the 2026-11-24 test), so the cause line is that capped leg's own note. */
  renderSuppressedHero(appWorkload(S));
  r.exclusionClause25 = /default membership: 5 of 7 declared legs/.test(note()) && /withdrawn from the default/.test(note());
  r.noFailingLeg25 = !/H100 SXM —/.test(note());
  S.total = 5000; afterScenarioAxisEdit("precision");
  renderSuppressedHero(appWorkload(S));
  r.suppressed5T = /HERO SUPPRESSED/.test(note());
  r.failingLegNamed5T = /H100/.test(note());
  r.h100Member5T = S.blend.h100 === 8 && !/H100 SXM excluded from the default/.test(note());
  r.margin5TSuppressed = document.getElementById('out-margin').textContent;
  return JSON.stringify(r);
})()`;

const PROBE_B = `(() => {
  const r = {};
  const note = () => document.getElementById('out-margin-note').textContent;
  r.mode = LANDING_HERO_MODE;
  r.margin = document.getElementById('out-margin').textContent;
  /* the release M2: the identity now sits in the status label IMMEDIATELY after the value node, inside the
     same tile — the crop unit is the value + its label, not the value node alone. */
  { const v = document.getElementById('out-margin'), st = document.getElementById('out-margin-status');
    r.marginStatus = st ? st.textContent : null;
    r.statusAdjacent = !!(v && st && v.nextElementSibling === st && v.closest('.tile') === st.closest('.tile')); }
  r.policyLabeled = /POLICY-LABELED SCENARIO OUTPUT/.test(note());
  r.exclusionAbsent = !/excluded from the default/.test(note());
  r.neverCentral = /never|central/.test(note());
  r.bandInNote = /sampled 3-point loaded-bytes policy sensitivity/.test(note());
  r.costShown = document.getElementById('out-cost').textContent !== '—';
  return JSON.stringify(r);
})()`;

const chrome = findChrome();
if (!chrome) { console.log("FAIL no chrome"); process.exit(1); }
const url = "file://" + SITE;

const a = await runPage(chrome, url, PROBE_A, "window.__LANDING_HERO_MODE_TEST__ = 'suppress';");
assert("A: suppress branch active via the test hook", a.mode === "suppress", a.mode);
// FA (specification J-9): at the revised flagship size the derivation excludes nothing, so the
// strict branch has nothing to suppress — the clean landing RENDERS under mode A too.
assert("A (FA): clean landing RENDERS at the revised size (no exclusion to suppress on)", /≈\d+%/.test(a.margin), a.margin);
assert("A (FA): no HERO SUPPRESSED lead on the clean landing", !a.suppressed);
assert("A (FA): cost/price render on the clean landing", a.cost !== "—" && a.price !== "—", a.cost + "/" + a.price);
assert("A: 3-point band receipt present", a.bandInNote);
assert("A: five-status vector emitted on fleet chip", a.statusVector);
assert("A: policy clause welded in fleet chip", a.policyClauseInChip);
assert("A: identity strip policy-labeled epistemic chip", a.stripPolicyLabeled);
assert("A: strip does not claim bare central", a.stripNotBareCentral);
assert("A: feasibility tile carries solved widths", a.feasWidths);
assert("A: edited scenario shows the number", a.afterEditShows, a.afterEditMargin);
assert("A: edited scenario keeps the band receipt", a.afterEditBand);
assert("A: edited scenario labeled MODIFIED", a.afterEditModified);
assert("A @5T (formatter probe): HERO SUPPRESSED lead renders", a.suppressed5T);
assert("A @5T (formatter probe): failing leg named from engine output", a.failingLegNamed5T);
assert("A @2.5T (formatter probe): with no capped leg, the membership exclusion clause (the Trainium withdrawal) is the cause line", a.exclusionClause25 && a.noFailingLeg25);
assert("A @5T (formatter probe): H100 holds Opus and stays a member at its declared 8 — named as a capped leg, never as excluded (the fleet rule's corrected test)", a.h100Member5T);
assert("A @5T (formatter probe): margin suppressed to —", a.margin5TSuppressed === "—", a.margin5TSuppressed);

const b = await runPage(chrome, url, PROBE_B);
assert("B: policy-labeled is the SHIPPED default (adopted choice)", b.mode === "policy-labeled", b.mode);
assert("B: landing margin displays", /≈\d+%/.test(b.margin), b.margin);
assert("B: POLICY-LABELED identity inline", b.policyLabeled);
assert("B (FA): NO exclusion clause on the revised-size clean landing (the membership is complete; the 5T exclusion story lives on the size case)", b.exclusionAbsent);
/* the release (2026-09-25; GPT Pro 09-12 finding 1, accepted: the qualifier "becomes a conspicuous normal-sized
   status label"). The D-3b crop bar is kept at the level it exists for — a crop of the number carries the
   identity — by requiring the label to be the value's NEXT SIBLING in the same tile, and the value to be the
   number alone. A missing, emptied, detached or relocated label fails; so does a qualifier left in the value. */
assert("B (R3/the release): the value token's own status label carries the policy-labeled identity, directly under the number (crop bar, the design requirements)",
  /policy-labeled scenario/.test(b.marginStatus || "") && b.statusAdjacent, JSON.stringify({ status: b.marginStatus, adjacent: b.statusAdjacent }));
assert("B (the release): the value node is the number alone", /^≈\d+%$/.test(b.margin), b.margin);
assert("B: band receipt present", b.bandInNote);
assert("B: cost/price render", b.costShown);

/* C — the range explorer's public-data row after a RESET (2026-10-11, the median rename; the review of record's
   round-2 P0). The row is headed "The public-data scenario (§5, expanded reasoning)": the median pinned at
   algorithmic lead 0. Its loaded-state tag is revealed on isCentralClean(), which is the median AS LOADED, lead on —
   the lead-adjusted baseline, a different and higher reading. So the tag names the lead-adjusted baseline; it never
   says the row's own reading is loaded. A static render cannot reach the clean-central state (the page opens on
   another preset), so this drives the page from a board route back through BOTH reset controls: the row's own load
   button and the identity strip's reset. */
const PROBE_C = `(async () => {
  const wait = ms => new Promise(res => setTimeout(res, ms));
  const read = () => {
    const rows = [...document.querySelectorAll('.central-return-row')];
    return {
      rows: rows.length,
      central: isCentralClean(),
      persp: (currentPersp() || {}).id || null,
      heads: rows.map(x => (x.querySelector('.config-name') || {}).textContent || null),
      tags: rows.map(x => { const t = x.querySelector('.config-loaded-tag'); return t ? { text: t.textContent, hidden: t.hidden } : null; }),
      btnHidden: rows.map(x => { const b = x.querySelector('.central-return-btn'); return b ? b.hidden : null; }),
    };
  };
  const r = {};
  const first = document.querySelector('.config-row:not(.central-return-row)');
  r.routeId = first ? first.dataset.config : null;
  loadExploration(r.routeId); await wait(500);
  r.route = read();
  document.querySelector('.central-return-row .central-return-btn').click(); await wait(500);
  r.rowReset = read();
  loadExploration(r.routeId); await wait(500);
  r.route2 = read();
  document.querySelector('.id-reset').click(); await wait(500);
  r.stripReset = read();
  return JSON.stringify(r);
})()`;
const LOADED_TAG = "· the lead-adjusted baseline is loaded in the calculator below";
const ROW_HEAD = "The public-data scenario (§5, expanded reasoning)";
const c = await runPage(chrome, url, PROBE_C);
const everyTag = (s, ok) => s.rows > 0 && s.tags.length === s.rows && s.tags.every(t => t && ok(t));
for (const [k, label] of [["route", "a board route"], ["route2", "the board route again"]]) {
  const s = c[k];
  assert(`C ${label}: loaded off the board, not the clean central state`, !!c.routeId && s.persp === c.routeId && s.central === false,
    JSON.stringify({ id: c.routeId, persp: s.persp, central: s.central }));
  assert(`C ${label}: the public-data row's loaded tag is hidden and its load button live`,
    everyTag(s, t => t.hidden === true) && s.btnHidden.every(h => h === false), JSON.stringify({ tags: s.tags, btnHidden: s.btnHidden }));
}
for (const [k, label] of [["rowReset", "the row's own load button"], ["stripReset", "the identity strip's reset"]]) {
  const s = c[k];
  assert(`C after ${label}: the lead-adjusted baseline is loaded (the median, clean, lead on)`, s.central === true && s.persp === "median",
    JSON.stringify({ central: s.central, persp: s.persp }));
  assert(`C after ${label}: the row keeps its public-data heading`, s.rows > 0 && s.heads.length === s.rows && s.heads.every(h => h === ROW_HEAD),
    JSON.stringify(s.heads));
  assert(`C after ${label}: the loaded tag shows and names the lead-adjusted baseline, not the row's own reading`,
    everyTag(s, t => t.hidden === false && t.text === LOADED_TAG), JSON.stringify(s.tags));
  assert(`C after ${label}: the row's load button hides`, s.btnHidden.length === s.rows && s.btnHidden.every(h => h === true), JSON.stringify(s.btnHidden));
}

console.log(failures ? `\n${failures} FAILURES` : "\nALL HERO-BRANCH PROBES PASS");
process.exit(failures ? 1 : 0);
