/* The fleet rule (option A, 2026-11-24) on the MCP transport — disclosure parity with the page:
   (1) a model's own seed that the rule filtered names the removed legs through the shared membership
       clause (the page's appPresetSeedMembership);
   (2) a published source's blend carries the same plain-English note the page shows when one of its
       accelerators cannot serve the model (engine publishedBlendServingNote);
   (3) a seed with no accelerator left says so where its mix still computes at the queried traffic (MCP
       returns that number, labelled); at the anchor traffic such a mix computes nothing, and MCP says so
       through its typed infeasible branch while the page shows no headline.
   And the controls: none of the three fires where it must not.
   Since the rule's corrected test (2026-11-26) an accelerator leaves only when it cannot hold the model's
   weights plus one full-length request, so no model's own seed loses a leg at its default size; every
   case below sits at a size where an accelerator truly cannot hold the model. */
import test from "node:test";
import assert from "node:assert/strict";
import { connectInMemory, engine, sc } from "./harness.mjs";

const h = await connectInMemory();
test.after(async () => { await h.close(); });
const run = async (args) => sc(await h.call("run_scenario", args));

test("rule seed: Grok's own blend at 11T discloses the one removed leg (H100, which cannot hold it) through the shared membership clause", async () => {
  const res = await run({ model: "grok", perspective: "median", overrides: { total: 11000 } });
  for (const where of [res.sentence, res.feasibility.note])
    assert.ok(where.includes("H100 SXM excluded from the default"), "H100 named as removed: " + where.slice(0, 300));
  for (const leg of ["H200", "GB200 NVL72", "GB300 NVL72"])
    assert.ok(!res.sentence.includes(leg + " excluded"), leg + " holds the model and is not named as removed");
  assert.match(res.sentence, /default membership: 3 of 4 declared legs/);
});

test("rule seed: at its default 1.5T Grok's own blend loses nothing — its capped legs hold the model — so there is no rule disclosure", async () => {
  const res = await run({ model: "grok", perspective: "median" });
  assert.ok(!res.sentence.includes("excluded from the default"), res.sentence.slice(0, 300));
  assert.equal(res.feasibility.legs.length, 4, "all four declared legs are priced");
});

test("rule seed: a caller's own blend is a chosen blend and gets no rule disclosure", async () => {
  const res = await run({ model: "grok", perspective: "median", overrides: { blend: { h100: 45, h200: 5, gb200: 25, gb300: 25 } } });
  assert.ok(!res.sentence.includes("excluded from the default"), res.sentence.slice(0, 300));
});

/* Since the rule's corrected test, a published replay whose accelerator cannot hold the model at the anchor
   renders no number there either (both published replays lock their traffic), so the MCP answers through its
   typed infeasible branch, which says no numeric result is computed; the blend itself is still the source's own. */
test("published source: DeepSeek's mix on Opus at 11.25T stays as published (H800, never filtered); H800 cannot hold Opus there, the engine note fires, and the MCP says no number is computed", async () => {
  const res = await run({ model: "opus", perspective: "deepseek", overrides: { total: 11250 } });
  const m = engine.MODELS.find((x) => x.id === "opus"), p = engine.PERSPECTIVES.find((x) => x.id === "deepseek");
  const s = engine.applyPresetSettings(m, p, { mode: "native" }); s.total = 11250;
  const note = engine.publishedBlendServingNote(m, p, s);
  assert.ok(note.length > 0 && /H800/.test(note) && /hold the model's weights plus one full-length request/.test(note),
    "the engine note fires for this state and says what the rule tests: " + note);
  assert.match(res.sentence, /Declared fleet infeasible at the selected serving topology for .*?; no numeric result is computed/);
  assert.equal(res.selection_receipt.this_result_pct, null, "no number");
  assert.ok(!res.sentence.includes("excluded from the default"), "a published blend is never filtered");
});

test("published source: no note at Opus's own size, nor at 5T, where H800 holds the model", async () => {
  for (const args of [{ model: "opus", perspective: "deepseek" }, { model: "opus", perspective: "deepseek", overrides: { total: 5000 } }]) {
    const res = await run(args);
    assert.ok(!/shown as published/.test(res.sentence), JSON.stringify(args) + ": " + res.sentence.slice(0, 300));
    assert.ok(Number.isFinite(res.selection_receipt.this_result_pct), JSON.stringify(args) + " computes its number");
  }
});

test("empty seed at the anchor traffic: DeepSeek R1 at 11.25T (its only leg, H800, cannot hold it) computes no number and says so; GLM-4.7 and Grok are not empty at their default sizes", async () => {
  const res = await run({ model: "dsr1", perspective: "median", overrides: { total: 11250 } });
  assert.match(res.sentence, /Declared fleet infeasible at the selected serving topology for .*?; no numeric result is computed/);
  assert.equal(res.selection_receipt.this_result_pct, null, "no number at the anchor traffic");
  /* the controls: GLM-4.7, whose three legs are all capped but hold the model, and Grok — neither is empty
     at its default size, so neither says it (under the rule's 2026-11-24 test GLM-4.7 did) and both return
     their numbers */
  for (const model of ["glm47", "grok"]) {
    const ctl = await run({ model, perspective: "median" });
    assert.ok(!/No accelerator that can serve/.test(ctl.sentence), model + " has members left and never says it");
    assert.ok(Number.isFinite(ctl.selection_receipt.this_result_pct), model + " returns its number");
  }
});

/* The statement itself is reached where the mix is empty at the model's own anchor yet still computes at the
   QUERIED traffic: Kimi at 13.25T, whose H800 and H20 cannot hold it at its Reference anchor, under a shorter
   custom 2:1 / 0% traffic (engine -31.31%, executed). */
test("empty seed at another traffic: Kimi at 13.25T, custom 2:1 / 0%, states that no accelerator that can serve is left, says what the rule tests, lists each leg's own reason, and labels the number a scenario output", async () => {
  const res = await run({ model: "kimi", perspective: "median", overrides: { total: 13250 }, traffic: { mode: "custom", io_ratio: 2, cache_hit: 0 } });
  const m = engine.MODELS.find((x) => x.id === "kimi"), p = engine.PERSPECTIVES.find((x) => x.id === "median");
  const s = engine.applyPresetSettings(m, p, { mode: "native" }); s.total = 13250;
  const seed = engine.presetSeedAt(m, p, s);
  assert.equal(seed.derivation.memberLegCount, 0, "the seed really is empty at 13.25T");
  assert.match(res.sentence, /No accelerator that can serve this model is left in its own default hardware mix at this size/);
  assert.match(res.sentence, /none can hold the model's weights plus one full-length request/);
  for (const x of seed.derivation.excluded)
    assert.ok(res.sentence.includes(`${engine.HW[x.hwKey].name} — ${x.reason}`), x.hwKey + " carries its own reason");
  assert.ok(seed.derivation.excluded.every((x) => /typed infeasible/.test(x.reason)), "every removed leg cannot hold the model — none is merely capped");
  assert.match(res.sentence, /Any value here is computed on that mix and is a scenario output only/);
  assert.ok(!/The page shows no headline number/.test(res.sentence), "off the clean default the page shows the number");
  assert.ok(Number.isFinite(res.selection_receipt.this_result_pct), "the mix computes at this traffic");
});

/* The MCP's size re-derivation for a preset-owned blend: without it the queried state keeps the 2.5T seed
   (H100 at 5) while the codec's preset baseline is the 11.25T seed, and the share link it mints is refused by
   its own decoder. (5T under the rule's 2026-11-24 test; at 5T H100 now holds Opus and stays.) */
test("preset seed at another size: the opening estimate at 11.25T drops H100 and mints a share link with no blend key", async () => {
  const res = await run({ model: "opus", perspective: "gptpro-r3", overrides: { total: 11250 } });
  const token = decodeURIComponent(res.share_url.split("?s=")[1]);
  const decoded = engine.decodeScenario(token);
  assert.ok(decoded, "the share link decodes");
  assert.ok(!("blend" in decoded), "no blend key rides a clean preset token");
  assert.equal(decoded.total, 11250);
  const legs = res.feasibility.legs.map((l) => l.hardware);
  assert.ok(!legs.includes("H100 SXM"), "H100's weight is 0 at 11.25T: " + JSON.stringify(legs));
  assert.deepEqual(legs.slice().sort(), ["GB200 NVL72", "GB300 NVL72", "H200", "TPU v7 Ironwood"]);
});
