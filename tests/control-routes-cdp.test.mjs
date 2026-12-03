/* CONTROL ROUTES — the three routes from a result to the assumptions that govern it (the 2026-09-12
   legibility review, finding 6): the task headings over the controls, the "Find an assumption"
   search, and the "What changes this result most?" block.

   Every assertion here reads the RENDERED controls column, not the declarations behind it: a
   declaration test stayed green when the heading condition became `if (false)`, when the search was
   never inserted and when the block's renderer returned at once (review of record, P1-2). Each of
   those three mutations must turn this file red; so must the column on a build without the routes.
   Nothing here may move a number: the search and the jumps are navigation, so S and the headline
   are compared before and after.
   Run: node tests/control-routes-cdp.test.mjs */
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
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
const HTML = [join(HERE, "..", "site", "index.html"), join(HERE, "..", "index.html")].find(existsSync);
const CHROME = findChrome();
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function pollActivePort(dir, ms = 15000) {
  const f = join(dir, "DevToolsActivePort");
  for (let t = 0; t < ms; t += 100) { if (existsSync(f)) { const p = readFileSync(f, "utf8").split("\n")[0].trim(); if (p) return p; } await sleep(100); }
  throw new Error("chrome did not expose DevToolsActivePort");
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
  if (r.exceptionDetails) throw new Error("page eval threw: " + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result.value;
};

async function withPage(fn, metrics) {
  const userDir = mkdtempSync(join(tmpdir(), "im-control-routes-cdp-"));
  const proc = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
    "--no-default-browser-check", "--remote-debugging-port=0", "--user-data-dir=" + userDir,
    "file://" + HTML], { stdio: "ignore" });
  let ws;
  try {
    const port = await pollActivePort(userDir);
    ws = new WebSocket(await pageTarget(port));
    await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", () => rej(new Error("ws error"))); });
    const send = cdpClient(ws);
    await send("Runtime.enable");
    const errors = [];
    ws.addEventListener("message", ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.method === "Runtime.exceptionThrown") errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    });
    await send("Emulation.setDeviceMetricsOverride", metrics);
    if (metrics.mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await send("Page.enable"); await send("Page.reload", { ignoreCache: true }); await sleep(600);
    let ready = false;
    for (let t = 0; t < 15000; t += 150) {
      if (await evalExpr(send, "(document.readyState!=='loading' && typeof buildControls==='function' && typeof renderMarginBand==='function' && !!document.querySelector('#controls .ctl-section'))")) { ready = true; break; }
      await sleep(150);
    }
    return await fn(send, ready, errors);
  } finally {
    try { ws && ws.close(); } catch {}
    try { proc.kill("SIGKILL"); } catch {}
    try { rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

const WORKLOAD = "Workload and billings", CAPACITY = "Capacity and serving cost", UNCERTAINTY = "Uncertainty and evidence";

const PROBE = `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const r = {};
  const ctl = document.getElementById('controls');
  const marginText = () => (document.getElementById('out-margin') || {}).textContent || '';
  const snapS = () => JSON.stringify(S);
  const kids = () => [...ctl.children];
  const isHead = n => n.matches('h3.ctl-task-head');

  /* 1. THE HEADINGS, AS RENDERED: which heading each built section sits under. */
  r.headings = kids().filter(isHead).map(n => n.textContent);
  let cur = null; r.under = {}; r.beforeAnyHeading = [];
  kids().forEach(n => {
    if (isHead(n)) cur = n.textContent;
    else if (n.matches('details.ctl-section')) { if (!cur) r.beforeAnyHeading.push(n.dataset.sectionTitle); r.under[n.dataset.sectionTitle] = cur; }
  });
  r.sectionCount = ctl.querySelectorAll('details.ctl-section').length;
  r.sectionCountExpected = SECTIONS.filter(s => !s.showIf || s.showIf(S)).length;
  const ui = kids().findIndex(n => isHead(n) && n.textContent === ${JSON.stringify(UNCERTAINTY)});
  r.whatUnderUncertainty = ui >= 0 && !!kids()[ui + 1] && kids()[ui + 1].id === 'ctl-what-changes';
  r.uncertaintyHoldsNoSlider = ui >= 0 && !kids().slice(ui).some(n => n.matches('details.ctl-section') || n.querySelector('input[type=range]'));
  r.titlesNotInExactlyOneGroup = (typeof TASK_GROUPS === 'undefined') ? ['TASK_GROUPS undefined']
    : SECTIONS.map(s => s.title).filter(t => TASK_GROUPS.filter(g => g.sections.includes(t)).length !== 1);

  /* 2. FIND AN ASSUMPTION: present above the first section, finds by explanation text, jumps and
     focuses, says so when nothing matches, wraps a long label, survives a rebuild, moves nothing. */
  const m0 = marginText(), s0 = snapS();
  let inp = document.getElementById('ctl-find-input');
  r.findPresent = !!inp;
  r.findAboveSections = !!inp && kids().indexOf(inp.closest('.ctl-find')) >= 0
    && kids().indexOf(inp.closest('.ctl-find')) < kids().findIndex(n => n.matches('details.ctl-section'));
  const typeIt = v => { inp = document.getElementById('ctl-find-input'); if (!inp) return [];
    inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));
    return [...document.querySelectorAll('#ctl-find-results li')]; };
  if (inp) {
    const hits = typeIt('utilization');
    r.utilFirst = hits[0] ? hits[0].textContent : null;
    const b = document.querySelector('#ctl-find-results .ctl-find-hit');
    if (b) { b.click(); await wait(300); }
    const ae = document.activeElement, row = ae && ae.closest('[data-param-key]');
    r.utilFocus = row ? row.dataset.paramKey : null;
    r.utilSectionOpen = !!(ae && ae.closest('details.ctl-section') && ae.closest('details.ctl-section').open);
    r.powerFindsByExplanation = typeIt('power').map(li => li.textContent);
    r.noneLine = typeIt('zzzqqq').map(li => li.className + '|' + li.textContent);
    typeIt('cache');
    buildControls(); await wait(80);
    const inp2 = document.getElementById('ctl-find-input');
    r.querySurvivesRebuild = !!inp2 && inp2.value === 'cache' && document.querySelectorAll('#ctl-find-results .ctl-find-hit').length > 0;
    typeIt('');
  }
  r.navigationMovesNothing = snapS() === s0 && marginText() === m0;

  /* 3. WHAT CHANGES THIS RESULT MOST: the block echoes the band beside the result — the same
     names, the same ≈ ranges, the same widest-first order, top five — and jumps to the control. */
  const box = () => document.getElementById('ctl-what-changes');
  const rng = s => (s.match(/≈\\d+% – ≈\\d+%/) || [''])[0];
  const bandMoving = () => [...document.querySelectorAll('#out-margin-band .band-per-dial li')]
    .filter(li => li.querySelector('.band-range'))
    .map(li => li.querySelector('.band-dial-name').textContent + ' ' + rng(li.textContent));
  const whatItems = () => box() ? [...box().querySelectorAll('.ctl-what-list li')]
    .map(li => (li.querySelector('.ctl-what-jump') || {}).textContent + ' ' + rng(li.textContent)) : [];
  r.whatPresent = !!box();
  r.atOpen = { band: bandMoving().slice(0, 5), what: whatItems() };
  S.dialRanges = Object.assign({}, S.dialRanges, { util: { lo: 50, hi: 80 }, billCacheHit: { lo: 60, hi: 95 } });
  renderMarginBand(); await wait(80);
  r.bounded = { band: bandMoving().slice(0, 5), what: whatItems() };
  const firstId = (typeof WHAT_CHANGES === 'object' && WHAT_CHANGES.per[0]) ? WHAT_CHANGES.per[0].id : null;
  r.firstId = firstId;
  const jb = box() && box().querySelector('.ctl-what-jump');
  if (jb) { jb.click(); await wait(300); }
  const ae2 = document.activeElement, row2 = ae2 && ae2.closest('[data-param-key]');
  r.jumpFocus = row2 ? row2.dataset.paramKey : null;
  buildControls(); await wait(80);
  r.afterRebuild = whatItems();

  /* 4. THREE ABSENCES, SAID DIFFERENTLY (review of record, P2-3). */
  S.dialRanges = {};
  renderMarginBand(); await wait(60);
  r.emptyText = box() ? box().textContent : '';
  S.hwMode = 'rent';
  S.dialRanges = { kwh: { lo: 0.05, hi: 0.12 } };
  renderMarginBand(); await wait(60);
  r.flatPrecondition = [...document.querySelectorAll('#out-margin-band .band-per-dial li')]
    .map(li => li.textContent).filter(t => /moves the margin by nothing/.test(t));
  r.inertText = box() ? box().textContent : '';
  r.inertMarked = !!(box() && box().querySelector('.ctl-what-inert'));
  return JSON.stringify(r);
})()`;

/* P2-4: on a phone-width column the longest label must wrap, not run past the column. */
const PROBE_WRAP = `(async () => {
  const r = {};
  const inp = document.getElementById('ctl-find-input');
  if (!inp) return JSON.stringify({ findPresent: false });
  inp.value = 'fit-transfer'; inp.dispatchEvent(new Event('input', { bubbles: true }));
  const hits = [...document.querySelectorAll('#ctl-find-results .ctl-find-hit')];
  const col = document.getElementById('controls').getBoundingClientRect();
  r.findPresent = true;
  r.hits = hits.length;
  r.longest = Math.max(0, ...hits.map(b => b.textContent.length));
  r.overflowing = hits.filter(b => b.getBoundingClientRect().right > col.right + 1).map(b => b.textContent.length);
  r.docOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  return JSON.stringify(r);
})()`;

async function main() {
  if (!HTML) { assert("locate site/index.html", false); return; }
  if (!CHROME) { assert("locate a chromium/chrome binary (release gate)", false, "none on PATH"); return; }
  await withPage(async (send, ready, errors) => {
    assert("control-routes page initialised", ready);
    if (!ready) return;
    const r = JSON.parse(await evalExpr(send, PROBE));
    assert("the three task headings render, in order", JSON.stringify(r.headings) === JSON.stringify([WORKLOAD, CAPACITY, UNCERTAINTY]),
      JSON.stringify(r.headings));
    assert("no section renders before the first heading", r.beforeAnyHeading.length === 0, r.beforeAnyHeading.join(", "));
    assert("every section shown is still built (headings add none, drop none)", r.sectionCount === r.sectionCountExpected && r.sectionCount > 0,
      `${r.sectionCount} vs ${r.sectionCountExpected}`);
    assert("Model architecture, Traffic mix and Pricing render under Workload and billings",
      ["Model architecture", "Traffic mix (I/O + cache)", "Pricing & discounts"].every(t => r.under[t] === WORKLOAD), JSON.stringify(r.under));
    assert("Hardware blend & cost and procurement render under Capacity and serving cost",
      ["Hardware blend & cost", "Procurement discounts by accelerator"].every(t => r.under[t] === CAPACITY), JSON.stringify(r.under));
    assert("Uncertainty and evidence holds the sensitivity block and no slider of its own", r.whatUnderUncertainty && r.uncertaintyHoldsNoSlider);
    assert("every engine section title is named by exactly one task group", r.titlesNotInExactlyOneGroup.length === 0,
      r.titlesNotInExactlyOneGroup.join(" | "));

    assert("Find an assumption renders above the first section", r.findPresent && r.findAboveSections);
    assert("'utilization' finds Fleet utilization first", /^Fleet utilization/.test(r.utilFirst || ""), String(r.utilFirst));
    assert("...and its button opens the section and focuses that control", r.utilFocus === "util" && r.utilSectionOpen,
      `${r.utilFocus} open=${r.utilSectionOpen}`);
    assert("a word only an explanation carries still finds a control ('power')", (r.powerFindsByExplanation || []).length > 0);
    assert("no match says so instead of an empty list", (r.noneLine || []).length === 1 && /ctl-find-none/.test(r.noneLine[0]), JSON.stringify(r.noneLine));
    assert("the query and its results survive a controls rebuild", r.querySurvivesRebuild === true);
    assert("searching and jumping move no number (S and the headline unchanged)", r.navigationMovesNothing === true);

    assert("What changes this result most? renders", r.whatPresent);
    assert("at page open it lists the band's widest ranges, same names, same ≈ ranges, same order",
      r.atOpen.what.length > 0 && JSON.stringify(r.atOpen.what) === JSON.stringify(r.atOpen.band),
      JSON.stringify(r.atOpen));
    assert("after bounding two more dials it follows the band (top five, same order)",
      r.bounded.what.length === Math.min(5, r.bounded.band.length) && r.bounded.what.length > 0
      && JSON.stringify(r.bounded.what) === JSON.stringify(r.bounded.band), JSON.stringify(r.bounded));
    assert("its first name jumps to that dial's control", !!r.firstId && !r.firstId.includes(".") ? r.jumpFocus === r.firstId : r.jumpFocus !== null,
      `${r.firstId} -> ${r.jumpFocus}`);
    assert("a controls rebuild repaints the block from the last computed bands", JSON.stringify(r.afterRebuild) === JSON.stringify(r.bounded.what),
      JSON.stringify(r.afterRebuild));

    assert("with no range declared it says nothing is bounded yet", /Nothing is bounded yet/.test(r.emptyText), r.emptyText.slice(0, 160));
    assert("precondition: on a rental basis an electricity range computes no change (the probe is not vacuous)",
      r.flatPrecondition.length === 1 && /electricity/i.test(r.flatPrecondition[0]), JSON.stringify(r.flatPrecondition));
    assert("...and the block does NOT say nothing is bounded: it says the declared range moves nothing here",
      !/Nothing is bounded yet/.test(r.inertText) && r.inertMarked && /none of those ranges moves the result/.test(r.inertText),
      r.inertText.slice(0, 200));
    assert("no page error while driving the routes", errors.length === 0, errors.slice(0, 2).join(" ; "));
  }, { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await withPage(async (send, ready, errors) => {
    assert("control-routes page initialised at phone width", ready);
    if (!ready) return;
    const w = JSON.parse(await evalExpr(send, PROBE_WRAP));
    assert("phone width: the search is present", w.findPresent);
    assert("phone width: 'fit-transfer' finds a long-labelled control (the wrap probe is not vacuous)", w.hits > 0 && w.longest > 60,
      `${w.hits} hits, longest ${w.longest}`);
    assert("phone width: every result button stays inside the controls column", (w.overflowing || []).length === 0,
      JSON.stringify(w.overflowing));
    assert("phone width: the results add no horizontal page scroll", w.docOverflow <= 0, String(w.docOverflow));
    assert("no page error at phone width", errors.length === 0, errors.slice(0, 2).join(" ; "));
  }, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
}
/* The verdict runs in a finally, so a missing browser or an early return cannot exit 0. */
try {
  await main();
} catch (err) {
  console.error("HARNESS ERROR:", err && err.message);
  failures++;
} finally {
  console.log(failures === 0 ? "\nALL CONTROL-ROUTES CDP CHECKS PASS" : `\n${failures} CONTROL-ROUTES CDP FAILURE(S)`);
  process.exitCode = failures === 0 ? 0 : 1;
}
