// The fleet rule (option A, 2026-11-24) in the real page: size-change re-derivation, the withheld
// headline, the published-source note, and the codec round trip. Since the rule's corrected test
// (2026-11-26) a leg leaves only when it cannot hold the model plus one full-length request, so the
// capped legs of the July Opus default, the opening estimate, Grok and GLM-4.7 STAY; the one exclusion
// a visitor's own controls reach is Trainium2 on Haiku at the size slider's top (6T), used below. Same raw-CDP/file:// harness pattern
// as fleet-mode-cdp.test.mjs: it launches its OWN headless browser on an ephemeral port with a fresh
// throwaway profile and never attaches to an existing one; no network.
// Run: node tests/fleet-rule-a-cdp.test.mjs
// FLEET_RULE_PAGE=<path to an index.html> points the same assertions at another copy of the page
// (used once, to measure what the page did before the rule).
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const HTML = process.env.FLEET_RULE_PAGE
  || [join(HERE, "..", "site", "index.html"), join(HERE, "..", "index.html")].find(existsSync);
let failures = 0;
const assert = (name, condition, detail = "") => {
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${condition ? "" : " — " + detail}`);
  if (!condition) failures++;
};
function findChrome() {
  for (const command of ["google-chrome", "chromium", "chromium-browser", "chrome"]) {
    try { return execSync(`command -v ${command}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
  }
  return null;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function activePort(directory, timeout = 15000) {
  const file = join(directory, "DevToolsActivePort");
  for (let elapsed = 0; elapsed < timeout; elapsed += 100) {
    if (existsSync(file)) { const port = readFileSync(file, "utf8").split("\n")[0].trim(); if (port) return port; }
    await sleep(100);
  }
  throw new Error("Chrome did not expose DevToolsActivePort");
}
async function pageTarget(port, timeout = 15000) {
  for (let elapsed = 0; elapsed < timeout; elapsed += 150) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("No page target");
}
function client(socket) {
  let id = 0; const pending = new Map();
  socket.addEventListener("message", (event) => {
    let message; try { message = JSON.parse(event.data); } catch { return; }
    if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const callId = ++id;
    pending.set(callId, (message) => message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result));
    socket.send(JSON.stringify({ id: callId, method, params }));
  });
}
async function evaluate(send, expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error("page eval failed: " + JSON.stringify(result.exceptionDetails).slice(0, 400));
  return result.result.value;
}

/* In-page helpers: drive the controls a visitor drives (the selectors, the total-case buttons, the
   total slider, a blend slider) through their own event handlers, then read the page's state. */
const HELPERS = `
  window.__fr = {
    pick(id, value) { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); },
    resetTo(model, persp) { this.pick('persp-preset', persp); this.pick('model-preset', model === 'sonnet' ? 'haiku' : 'sonnet'); this.pick('model-preset', model); },
    caseButton(label) { const b = [...document.querySelectorAll('.tk-case')].find(x => x.textContent === label); if (!b) throw new Error('no ' + label + ' case button'); b.click(); },
    setTotal(v) {
      const pdef = SECTIONS.flatMap(s => s.params).find(x => x.k === 'total');
      const inp = document.querySelector('.param[data-param-key="total"] input[type=range]');
      inp.value = Math.round(sliderPos(pdef, v) * 1000); inp.dispatchEvent(new Event('input', { bubbles: true }));
    },
    setBlendLeg(index, v) { const inp = document.querySelectorAll('.hw-row')[index].querySelector('input[type=range]'); inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); },
    hero() { return { margin: (document.getElementById('out-margin')?.textContent || '').trim(), tile: (document.querySelector('.tile-hero')?.textContent || '').replace(/\\s+/g, ' ') }; },
    blend() { return JSON.stringify(S.blend); },
    seedNow() { const m = currentModel(), p = windowBaseScenario(); return JSON.stringify(fleetBaselineBlend('preset', S, { modelId: m.id, customDonor: S.customDonor, perspId: p.id })); },
  };
  true`;

async function main() {
  const chrome = findChrome();
  if (!HTML || !existsSync(HTML)) { assert("FR-CDP-0 site index exists", false); return; }
  if (!chrome) { assert("FR-CDP-0 Chrome binary exists", false); return; }
  const directory = mkdtempSync(join(tmpdir(), "im-fleet-rule-cdp-"));
  const proc = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
    "--no-default-browser-check", "--remote-debugging-port=0", "--user-data-dir=" + directory, "file://" + HTML],
  { stdio: "ignore" });
  let socket;
  const cleanup = () => { try { socket?.close(); } catch {} try { proc.kill("SIGKILL"); } catch {}
    try { rmSync(directory, { recursive: true, force: true }); } catch {} };
  try {
    const port = await activePort(directory), url = await pageTarget(port);
    socket = new WebSocket(url);
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve); socket.addEventListener("error", reject); });
    const send = client(socket); await send("Runtime.enable");
    let ready = false;
    for (let elapsed = 0; elapsed < 20000; elapsed += 150) {
      if (await evaluate(send, "document.readyState === 'complete' && typeof applyPreset === 'function' && !!(document.getElementById('out-margin')?.textContent || '').trim()")) { ready = true; break; }
      await sleep(150);
    }
    assert("FR-CDP-1 page initializes", ready);
    if (!ready) return;
    await evaluate(send, HELPERS);

    // A — the Opus default fleet on a size change: at 5T H100 holds Opus (capped) and STAYS at its declared 8
    const a = await evaluate(send, `(() => { __fr.resetTo('opus', 'median');
      const before = { fleet: FLEET_ID, h100: S.blend.h100 }; __fr.caseButton('5T');
      return { before, after: { fleet: FLEET_ID, h100: S.blend.h100, total: S.total, seedNow: JSON.stringify(fleetBaselineBlend(DEFAULT_FLEET_ID, S, appEngineContext())), blend: __fr.blend() } }; })()`);
    assert("FR-CDP-A the Opus default fleet re-derives on a size change and keeps the capped H100 (8 at 2.5T, still 8 at 5T — the 2026-11-24 test zeroed it)",
      a.before.fleet === "na-blend" && a.before.h100 === 8 && a.after.fleet === "na-blend" && a.after.total === 5000 && a.after.h100 === 8
      && a.after.blend === a.after.seedNow, JSON.stringify(a));

    // B — the estimate the page opens on keeps its capped H100 at 5T, and its 5T link round-trips
    const b = await evaluate(send, `(() => { __fr.resetTo('opus', 'gptpro-r3');
      const before = { fleet: FLEET_ID, blend: __fr.blend() }; __fr.caseButton('5T');
      const at5 = { fleet: FLEET_ID, blend: __fr.blend(), total: S.total };
      let tok = null, dec = null, err = null;
      try { tok = encodeScenario(S, currentModel().id, currentPersp().id, resolvedTraffic(), null, { fleet: FLEET_ID, totalCase: TOTAL_CASE_ID, interlock: INTERLOCK }); dec = decodeScenario(tok); } catch (e) { err = String(e.message || e).slice(0, 120); }
      __fr.caseButton('2.5T');
      return { before, at5, back: __fr.blend(), decoded: !!dec, blendKey: !!(dec && 'blend' in dec), err }; })()`);
    assert("FR-CDP-B1 the opening estimate (gptpro-r3) at 5T: every leg at its declared weight — H100 holds Opus there (capped) — identity still the preset's",
      b.before.fleet === "preset" && b.before.blend === JSON.stringify({ h100: 5, h200: 10, gb200: 25, gb300: 20, tpu7: 40 })
      && b.at5.fleet === "preset" && b.at5.total === 5000 && b.at5.blend === JSON.stringify({ h100: 5, h200: 10, gb200: 25, gb300: 20, tpu7: 40 }),
      JSON.stringify(b));
    assert("FR-CDP-B2 the 5T share link mints, decodes and carries no blend key (the codec baseline is the re-derived seed)",
      b.decoded && !b.blendKey, JSON.stringify(b));
    assert("FR-CDP-B3 back at 2.5T the seed is the declared blend",
      b.back === JSON.stringify({ h100: 5, h200: 10, gb200: 25, gb300: 20, tpu7: 40 }), JSON.stringify(b));

    // B' — a size change that DOES cross a holding boundary within the visitor's own controls: Haiku's mix
    // (the calculator's defaults) at the size slider's top, 6T, where Trainium2 cannot hold the model
    const b2 = await evaluate(send, `(async () => { __fr.resetTo('haiku', 'median');
      const before = { fleet: FLEET_ID, blend: __fr.blend() }; __fr.setTotal(6000);
      for (let i = 0; i < 40 && S.total !== 6000; i++) await new Promise(r => setTimeout(r, 50));
      /* The disclosure is read from appDefaultMembership(), the one function the slider-row marker and the
         shared membership clause consume. (The share rows themselves are built with the controls and are not
         rebuilt by a slider size edit — a pre-existing page behaviour, recorded rather than changed here.) */
      const memb = appDefaultMembership();
      const at6 = { fleet: FLEET_ID, total: S.total, blend: __fr.blend(), seedNow: __fr.seedNow(),
        excluded: memb ? memb.excluded.map(x => x.hwKey) : null, clause: memb ? membershipExclusionClause(memb) : "" };
      __fr.setTotal(350);
      return { before, at6, back: { blend: __fr.blend(), total: S.total } }; })()`);
    assert("FR-CDP-B4 Haiku at 6T: Trainium2 cannot hold the model and goes to 0, every other leg keeps its declared weight, and the page's membership disclosure names it",
      b2.before.fleet === "preset" && b2.at6.fleet === "preset" && b2.at6.total === 6000
      && JSON.parse(b2.at6.blend).trn2 === 0 && JSON.parse(b2.before.blend).trn2 > 0
      && Object.entries(JSON.parse(b2.at6.blend)).every(([k, v]) => k === "trn2" || v === JSON.parse(b2.before.blend)[k])
      && b2.at6.blend === b2.at6.seedNow && JSON.stringify(b2.at6.excluded) === JSON.stringify(["trn2"])
      && /Trainium2 excluded from the default/.test(b2.at6.clause) && /typed infeasible/.test(b2.at6.clause), JSON.stringify(b2));
    assert("FR-CDP-B5 ...and back at Haiku's own size the seed is the declared blend again (re-derived, not sticky)",
      b2.back.blend === b2.before.blend, JSON.stringify(b2.back));

    // C — a visitor's own blend edit is never overwritten by a size change
    const c = await evaluate(send, `(() => { __fr.resetTo('opus', 'gptpro-r3'); __fr.setBlendLeg(0, 10);
      const edited = { fleet: FLEET_ID, h100: S.blend.h100 }; __fr.caseButton('5T');
      return { edited, after: { fleet: FLEET_ID, h100: S.blend.h100, total: S.total } }; })()`);
    assert("FR-CDP-C a visitor's blend edit forks to Custom and survives a size change untouched",
      c.edited.fleet === "custom" && c.edited.h100 === 10 && c.after.fleet === "custom" && c.after.h100 === 10 && c.after.total === 5000,
      JSON.stringify(c));

    // D — Grok's own blend: all four declared legs (H100, H200 and GB200 hold it, capped), nothing marked excluded
    const d = await evaluate(send, `(() => { __fr.resetTo('grok', 'median');
      const seed = { fleet: FLEET_ID, blend: __fr.blend(), hero: __fr.hero().margin,
        rows: [...document.querySelectorAll('.hw-row')].slice(0, 4).map(r => (r.querySelector('.hw-pct')?.textContent || '').trim()) };
      __fr.setTotal(600);
      return { seed, after: { fleet: FLEET_ID, total: S.total, blend: __fr.blend(), seedNow: __fr.seedNow() } }; })()`);
    assert("FR-CDP-D1 Grok opens on its declared four-leg blend with a headline number (the 2026-11-24 test left GB300 alone)",
      d.seed.fleet === "preset" && d.seed.blend === JSON.stringify({ h100: 45, h200: 5, gb200: 25, gb300: 25 }) && /\d/.test(d.seed.hero),
      JSON.stringify(d));
    assert("FR-CDP-D2 no slider row is marked excluded — the rule removed nothing",
      d.seed.rows.every(t => !/excluded from the default/.test(t)), JSON.stringify(d.seed.rows));
    assert("FR-CDP-D3 a size change re-derives Grok's seed at the new size (blend == the rule's seed there)",
      d.after.fleet === "preset" && d.after.total !== 1500 && d.after.blend === d.after.seedNow, JSON.stringify(d.after));

    // E — GLM-4.7: its three legs are capped but hold the model, so its clean default shows a headline number
    const e = await evaluate(send, `(async () => { __fr.resetTo('glm47', 'median');
      for (let i = 0; i < 40 && __fr.hero().margin === ''; i++) await new Promise(r => setTimeout(r, 100));
      return { clean: __fr.hero(), blend: __fr.blend(), total: S.total }; })()`);
    assert("FR-CDP-E1 GLM-4.7's clean default shows its headline number, not the withheld-headline notice (the 2026-11-24 test withheld it)",
      /\d/.test(e.clean.margin) && e.clean.margin !== "—" && !/NO HEADLINE NUMBER/.test(e.clean.tile), JSON.stringify(e.clean).slice(0, 400));
    assert("FR-CDP-E2 ...on its declared blend",
      e.blend === JSON.stringify({ ascend: 40, h800: 40, h20: 20 }), JSON.stringify(e));

    // F — a published source's blend is shown as published; H800 holds Opus at 2.5T and at 5T, so no note
    const f = await evaluate(send, `(() => { __fr.resetTo('opus', 'deepseek');
      const at25 = { tile: __fr.hero().tile, blend: __fr.blend() }; __fr.caseButton('5T');
      return { at25, at5: { tile: __fr.hero().tile, blend: __fr.blend(), total: S.total } }; })()`);
    assert("FR-CDP-F1 the DeepSeek replay on Opus at 2.5T: every leg serves, the blend is as published, no note",
      f.at25.blend === JSON.stringify({ h800: 100 }) && !/shown as published/.test(f.at25.tile), JSON.stringify(f.at25).slice(0, 300));
    assert("FR-CDP-F2 at 5T the blend stays as published and, since H800 still holds Opus, the page adds no note",
      f.at5.total === 5000 && f.at5.blend === JSON.stringify({ h800: 100 }) && !/shown as published/.test(f.at5.tile),
      JSON.stringify(f.at5).slice(0, 600));
    // G — back from the per-DC composer: a page-derived seed re-derives at the current size; a visitor's blend is kept
    const composeAt25ThenResize = (edit) => `(async () => { __fr.resetTo('opus', 'gptpro-r3'); ${edit}
      const before = { fleet: FLEET_ID, blend: __fr.blend() };
      document.querySelectorAll('.fleet-mode-button')[1].click();
      const dialog = document.querySelector('#fleet-dc-composer');
      [...dialog.querySelectorAll('.cf-dc-row input[type="checkbox"]')].filter(i => i.value === 'anthropic-tpu-commitment').forEach(i => { i.checked = true; });
      dialog.querySelector('.cf-compose-dc').click();
      const advanced = FLEET_ID;
      __fr.caseButton('5T');
      document.querySelectorAll('.fleet-mode-button')[0].click();
      return { before, advanced, after: { fleet: FLEET_ID, blend: __fr.blend(), total: S.total } }; })()`;
    const g1 = await evaluate(send, composeAt25ThenResize(""));
    assert("FR-CDP-G1 back from the per-DC composer after a size change, the opening estimate's seed is the rule's seed at the current size (5T: the declared blend — H100 holds Opus there)",
      g1.before.fleet === "preset" && /^cf:/.test(g1.advanced) && g1.after.fleet === "preset" && g1.after.total === 5000
      && g1.after.blend === JSON.stringify({ h100: 5, h200: 10, gb200: 25, gb300: 20, tpu7: 40 }), JSON.stringify(g1));
    const g2 = await evaluate(send, composeAt25ThenResize("__fr.setBlendLeg(0, 10);"));
    assert("FR-CDP-G2 ...while a visitor's own blend comes back exactly as they left it",
      g2.before.fleet === "custom" && g2.after.fleet === "custom" && JSON.parse(g2.after.blend).h100 === 10
      && g2.after.blend === g2.before.blend, JSON.stringify(g2));
  } catch (error) {
    assert("FR-CDP harness completes", false, String(error?.message || error));
  } finally { cleanup(); }
}
/* The verdict survives an early return (same rule as the other browser suites): it runs in a finally
   that covers setup, readiness and the body, and process.exitCode lets output flush. */
try { await main(); }
catch (error) { assert("FR-CDP main completes", false, String(error?.message || error)); }
finally {
  console.log(failures === 0 ? "\nALL FLEET-RULE CDP CHECKS PASS" : `\n${failures} FLEET-RULE CDP FAILURE(S)`);
  process.exitCode = failures === 0 ? 0 : 1;
}
