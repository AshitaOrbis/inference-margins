/* b9 UX-B — U-16 / U-16b: the #report restructure must move NO MCP transport text.
   Design contract: research/b9-ux-memo.md §17.1, §17.3, §17.8.
//
   WHY THIS FILE LIVES HERE AND NOT IN THE CDP SUITE (R3 P1-6, upheld):
   `npm run test:browser` does not build the MCP package, and `mcp-server/dist` is ignored generated
   output that can be stale — a parity assertion run against a stale dist proves nothing. This
   package's own `test` script is `npm run build && node --test "test/*.test.mjs"`, so this file is
   picked up automatically, after a fresh build, with no script edit.
//
   WHAT IT ASSERTS, AND WHY EACH PART IS NEEDED:
   * NORMALIZED text for report-s1..s10 AND front-page, byte-identical to the fixture captured at
     bedcc23 BEFORE any markup existed to corrupt it. front-page matters on its own: without a
     wrapper-scoped strip its normalized text gains ~420 characters from ten expand/collapse labels.
   * RAW text against the sidecar, because the capture stores whitespace-normalized text
     (\s+ -> " ") and therefore CANNOT see a newline-only change (design gate P1-7).
   * NODE vs WORKER equality. `worker/scripts/build.mjs` only asserts that the Worker source
     CONTAINS the Node helper's text — an adversarial Worker file could carry it in a comment and
     execute something else. This closes that hole behaviourally, on output.
   * EXACTLY TEN summaries stripped, and the six §10 provider summaries still present. The strip
     regex is class-scoped by construction, but a future markup drift could make it silently MISS —
     counting turns that into a loud failure instead of quietly changed transport text.
   * U-16b, the NEGATIVE CONTROL: with the strip disabled the assertion must FAIL. A parity test
     that cannot fail proves nothing — this is the same discipline that caught UX-A's U-6 control
     passing vacuously.
   Run: node --test mcp-server/test/report-text-parity.test.mjs  (after `npm --prefix mcp-server run build`) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const norm = (s) => s.replace(/\s+/g, " ").trim();

const { htmlToText: nodeHtmlToText } = await import(join(ROOT, "mcp-server/dist/reports.js"));
const index = readFileSync(join(ROOT, "site/index.html"), "utf8");
const capture = JSON.parse(readFileSync(join(ROOT, "tests/fixtures-mcp-report-sections-bedcc23.json"), "utf8"));
const sidecar = JSON.parse(readFileSync(join(ROOT, "tests/fixtures-mcp-report-raw-bedcc23.json"), "utf8"));

/* The Worker helper is a byte-identical copy of the Node one (build.mjs fails the build on drift).
   It is TypeScript, so it is exercised here by transcribing its regex chain out of the source —
   which also means a Worker-only edit that the containment gate would tolerate shows up as a
   text difference right here. */
const workerSrc = readFileSync(join(ROOT, "mcp-server/worker/overrides/reports.ts"), "utf8");
const nodeSrc = readFileSync(join(ROOT, "mcp-server/src/reports.ts"), "utf8");
const bodyOf = (src, marker) => { const i = src.indexOf(marker); const j = src.indexOf("\n}", i); return src.slice(i, j + 2); };

/* v2.2.0 PRODUCTION RELEASE — DECLARED TEXT DELTAS (an adjudication of
   2026-08-06). The bedcc23 capture below stays BYTE-FROZEN: its whole value is predating the
   markup, so it is never re-captured. What moved here is CONTENT, not markup — merging the b9 arc
   to master carried v2.1.12's two owner-APPROVED RAISE Summit paragraphs into §7 (Anthropic's
   claimed first gross profit) and §10 (OpenAI's margin trajectory), and re-stamped the footer
   release manifest. Verified by extraction diff against the pre-merge dev tip 5325791: on
   report-s7 the ONLY change is the §7 paragraph, on report-s10 the ONLY change is the §10 OpenAI
   paragraph, and on front-page the ONLY changes are those two plus the footer manifest line. Every
   id NOT listed here, and any further drift on a listed id, still fails — this declares three
   authorized deltas, it does not relax the gate. */
/* 2026-08-07 HOTFIX — ONE FURTHER AUTHORIZED DELTA, front-page only. The §"interlock" bullet said a
   1.25x stack multiplier is "≈ +2.9 months at 3×/yr". On this engine's own trend model it is +2.4374;
   +2.9 is the months-equivalent of 1.30x. One number, corrected to +2.4, and the fixture stays
   BYTE-FROZEN as designed — this declares the delta rather than re-capturing the capture whose whole
   value is predating the markup. Verified by extraction diff against the previous commit: the
   front-page transport text differs on EXACTLY ONE line, and on that line by exactly "2.9" -> "2.4".
   No report-sN slice moves, because the bullet lives outside them. */
/* 2026-08-13 V3.0.0 ALIGNMENT — ONE FURTHER AUTHORIZED DELTA, front-page only (adjudicated
   2026-08-13 per plan D-10: badge v3.0, machine identity 3.0.0 on all four
   surfaces). Verified by extraction diff old-vs-new through the COMPILED runtime extractor:
   the transport text differs on EXACTLY TWO lines — the subtitle ("live v2.2 path" → "live v3.0
   path") and the footer release-manifest line (methodology v3.0 · engine v3.0.0-2026-08-13).
   No report-sN slice moves. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-13 V3.0.1 VERSION-STRING SWEEP — ONE FURTHER AUTHORIZED DELTA, front-page only
   (the author's rule: current-identity strings neutral/v3.0; historical boundaries dated).
   Extraction diff through the compiled runtime extractor: EXACTLY THREE lines move — the
   deprecation prose ("before v2.2 (2026-08-06)"), the roofline sentence (version-neutral),
   and the byline (current-methodology anchor). report-s3 moves by EXACTLY the roofline sentence
   ("The v2.2 roofline makes" → "The live roofline path makes") and nothing else. */
/* 2026-08-16 ESTIMATES-CARDS REBUILD — TWO FURTHER AUTHORIZED DELTAS, report-s5 and the
   front-page slice that contains it (owner rulings q-margins-estimates-legibility-rebuild = A and
   q-margins-estimates-headline-basis = A, both 2026-08-13; build spec
   the estimates-cards specification of 2026-08-13, unpublished).
   §5 is where the ruling landed: the two QUOTED adjudicator cards replace the verdict block as the
   visible surface, and that block's prose is preserved verbatim inside the section expander. This
   IS a content delta and is declared as one — transport text SHOULD move, because the two estimates
   the owner asked for were never on the page at all. Verified by extraction diff through the
   compiled runtime extractor at DUMP_PARITY_HASHES=1: EXACTLY report-s5, report-s6 and front-page move; s1,
   s2, s4, s6, s7, s8, s9, s10 and the three earlier declared deltas are byte-identical to their
   prior expectations. The bedcc23 capture stays BYTE-FROZEN as designed — its whole value is
   predating the markup, so it is never re-captured. */
/* 2026-08-16 a-im-legibility — TWO FURTHER AUTHORIZED DELTAS, report-s5 and the front-page slice
   that contains it (owner annotations on the staged markup preview, verbatim: "This should be at
   the top, how did it end up down here, this is almost exactly what I wanted" and "This should be
   at the top, not way down here, and collapsed, not fully expanded and rambling"). The two estimate
   cards and the stress test are HOISTED out of §5 to the top of the page, collapsed; §5 keeps its
   heading and its expander and carries a one-line pointer to them. §5 also loses its
   round-over-round narration under his standing rule that version history belongs in the changelog.
   Both are content deltas and are declared as such — transport text SHOULD move when the page's
   information architecture moves. Verified by extraction diff through the compiled runtime
   extractor at DUMP_PARITY_HASHES=1: EXACTLY report-s5, report-s6 and front-page move; s1, s2, s3, s4, s6, s7,
   s8, s9, s10 are byte-identical to their prior expectations, including the three earlier declared
   deltas. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-16 cards-vintage — ONE FURTHER AUTHORIZED DELTA, front-page only (owner ruling
   q-margins-cards-vintage = B, answered 2026-08-16T14:17Z): the hoisted estimate-card faces move
   from the round-2 to the round-3 self-authored readings so the headline agrees with the
   calculator's opening state. Pro face 83.1 % / 68–92 % on the list basis its author stated round 3
   on; Fable face ≈77 % unchanged, span widened to 65–82 %; round-2 pairs preserved inside the
   expanders. A content delta, declared as such. Verified by extraction diff at
   DUMP_PARITY_HASHES=1: EXACTLY front-page moves; report-s1..s10 — including s5, which the cards
   left in the legibility hoist — are byte-identical to their prior expectations. */
/* 2026-08-17 annotations — ONE FURTHER AUTHORIZED DELTA, front-page only (the author's direction;
   the eleven markup annotations of 2026-08-16 are the instruction set). Three content changes land
   in this slice. (1) The answer tile COLLAPSES: label, number, a title-length subject and the
   landing reading stay above the fold; the full scope declaration and every band/span line move
   inside #fa-full. Nothing is deleted and no node changes id — the transport sees a containment
   change as a text change because it extracts the slice, which is exactly what a declared delta is
   for. (2) The two estimate expanders lose their round-over-round narration under his standing
   changelog rule, and both round-2 pairs move VERBATIM to research/changelog.md; the provenance
   lines naming which authored statement each face quotes are kept. (3) The cost chart's subtitle
   gains one clause saying its bars are clickable. Content deltas, declared as such. Verified by
   extraction diff through the compiled runtime extractor at DUMP_PARITY_HASHES=1: EXACTLY
   front-page moves; report-s1..s10 are byte-identical to their prior expectations, including all
   four earlier declared deltas. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-18 tile position — ONE FURTHER AUTHORIZED DELTA, front-page only (the adopted
   decision, verbatim: "The 83% tile should be at the top, alongside fable estimate, as I
   described in note 11"). It answers the POSITION half of the author's tile annotation, which the 2026-08-17
   annotation work left needing a ruling rather than moving the wrong tile on a guess. The ≈83%
   headline tile leaves .hero-row and becomes the head of the projections block — tile, then the two
   hoisted estimate cards and the stress test, then the answer tile — and the four supporting output
   tiles (blended cost, effective price, cost per 1M output, serving feasibility) follow below it.
   Its tail collapses behind one summary line, the treatment #fa-full already got for the answer tile; the
   mandatory disclosure surfaces stay on the face, uncollapsed, because a number may never be
   readable without the sentence that qualifies it. A layout delta, declared as one — no computed
   value moves, and the WIDE 270-state render-parity hash is unchanged as the executed proof.
   Verified by extraction diff old-vs-new through the COMPILED runtime extractor at
   DUMP_PARITY_HASHES=1: front-page differs by exactly TWO things — the four supporting tiles'
   twenty text lines relocating from above the estimates block to below the answer tile, and ONE
   added line, the new collapse's summary ("The stated reading, the bounded dial ranges and the mix
   envelope"). Nothing else in the slice moves. report-s1..s10 are byte-identical to their prior
   expectations, including all five earlier declared deltas. The bedcc23 capture stays BYTE-FROZEN
   as designed. */
/* 2026-08-18 desktop layout — ONE FURTHER AUTHORIZED DELTA, front-page only (two notes from the
   author). It repairs a miss that shipped green twice: "The Fable display still isnt there either
   way… point 11 was a spot where you had exactly what I wanted displayed at the start much lower in
   the page, and now you cant figure out how to do it", under the interpretive rule "you have to
   actually understand it as being laid out on a desktop screen, not mobile".
   What moved: the ≈83% tile and the two estimate cards leave .controls-col for a new full-width
   #projections band placed above the evidence board, and #estimates-top stops being a <details>
   closed at first paint — measured live, the Fable card was NOT DISPLAYED on either viewport, and
   the author's annotation approved the pair as it RENDERED in §5, not as a summary line you click.
   A PURE REORDER, and that is an executed claim, not a characterization: the extraction diff
   old-vs-new through the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 has 689 lines before
   and 689 after, ZERO lines added, ZERO removed, and the two line MULTISETS ARE IDENTICAL. The
   only difference is position: the projections text now precedes the 26 lines of the range
   explorer, saved-scenarios panel, evidence catalog and the Model / Traffic-mix control copy that
   used to stand above it. No sentence on this page gained, lost or changed a word, and the WIDE
   270-state render-parity hash is unchanged as the executed proof that no computed value moved.
   report-s1..s10 are byte-identical to their prior expectations, including all six earlier declared
   deltas — §5's slice does not move because the cards were already hoisted out of it on 2026-08-16.
   SECOND MOVE, SAME LEG, folded into this one delta: #final-answer joins the band, because
   the answer-tile annotation says the answer tile "needs to be top with other projections" and lifting the tile and
   the estimates out of .controls-col without it left it below the evidence board while its own
   projections sat above — a regression this leg introduced and repaired rather than shipped. The
   pure-reorder property is re-verified against the PRE-LEG tree (acb7674~1), not merely against the
   intermediate commit: 689 lines both sides, zero added, zero removed, multisets identical.
   The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-18 d-im-followups — ONE FURTHER AUTHORIZED DELTA, front-page only (owner answer
   q-im-desktop-followups = A, enacting the two items d-im-desktop put in his court instead of
   guessing at). Only ONE of the two items touches transport at all.
   ITEM 1 (#dossier deduped to ONE route) contributes NOTHING to this delta, by construction: the
   markup change is a new .dossier-block wrapper and #preset-note promoted out of the <summary>,
   and #preset-note is EMPTY in the static bytes (app.js writes it), while the hint text is
   byte-identical. The route selection is pure CSS. Measured dossierRoutesVisible 2 -> 1 at both
   viewports, on exactly the terms ruled for the methods box: fine pointer keeps the disclosure,
   coarse keeps the popup trigger.
   ITEM 2 (the justification stack leaves the answer-tile FACE for #fa-full) is the whole delta,
   and it is A PURE REORDER — an executed claim, not a characterization. The extraction diff
   old-vs-new through the COMPILED runtime extractor at DUMP_PARITY_HASHES=1, taken against the
   PRE-LEG tree (b35eca4), has 689 lines before and 689 after, ZERO added, ZERO removed, and the
   two line MULTISETS ARE IDENTICAL. The only difference is position, in a 13-line window at
   offsets 133-145 with 133 lines of common prefix and 543 of common suffix: #fa-basis-declaration,
   #fa-higher and #fa-exec-summary now sit INSIDE #fa-full, before its terminal invitation line, so
   "Why not the higher numbers?" and "What would have to be true to reach the higher readings"
   (each with its own trigger label) precede "Read the rationale and evidence chain →" instead of
   following it, and #fa-deeper-trigger's own label moves ahead of the collapse summary because the
   trigger moves ABOVE #fa-full (design gate P0-1: a trigger sits before its disclosure so its
   position is stable whether the section is open or closed — which matters more, not less, now
   that an expanded #fa-full carries the justification stack). No sentence gained, lost or changed
   a word.
   WHY: the answer-tile annotation asked for a short title and a COLLAPSED tile, and the shipped tile was still
   1,444 px tall on desktop and 3,512 px on mobile with #fa-full closed — #fa-higher alone was
   837 px / 2,548 px of that. After: 429 px and 693 px. No computed value moves and the WIDE
   270-state render-parity hash is unchanged as the executed proof. report-s1..s10 are
   byte-identical to their prior expectations, including all seven earlier declared deltas. The
   bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-22 im-arc T1 — ONE FURTHER AUTHORIZED DELTA, front-page only (plan §1 T1,
   owner answer d-20260822-4c26). The front-page report now carries the second owned/TCO card,
   the visible rental-inclusive segment, paired per-accelerator basis tables, and the rent-toggle
   label commissioned for T1. This is an intentional content delta, not markup leakage: the new
   explanations are part of the calculator surface returned by get_report("front-page"). Executed
   with DUMP_PARITY_HASHES=1 after a fresh MCP build: report-s1..s10 remain byte-identical to their
   prior expectations and only front-page moves. The bedcc23 capture remains frozen. */
/* im-arc T2 fix (Sol review 2026-08-23, finding P1-1): ONE FURTHER
   AUTHORIZED DELTA, front-page only. The static counterpart label now states
   “If ALL sections were owned,” matching the live all-section repricer. The
   ten report sections remain byte-identical; the bedcc23 capture stays frozen. */
/* 2026-08-23 im-arc director content correction — ONE FURTHER AUTHORIZED DELTA, four
   sentences across §1, §7, §10 and (therefore) the front-page slice. These are the corrections
   the VERIFIED analyst-divergence page (research/analyst-divergence.html, two blind arms
   converged) queued against the front page: (1) the Zephyr 90–95% sentence now cites his Jun-24
   post and says the basis is UNSTATED in his own words, instead of reading it as a blended-fleet
   figure; (2) the Opus ">80%" line is upgraded from a secondary summary to the Sequoia transcript;
   (3) RAISE's "first gross profit" is flagged as an unverified summary-level claim; (4) the
   "~30%/~50%" starting points are withdrawn. Each links the research page. Executed with
   DUMP_PARITY_HASHES=1 after a fresh MCP build: EXACTLY report-s1, report-s7, report-s10 and
   front-page move (norm and raw); s2, s3, s4, s5, s6, s8, s9 are byte-identical to their prior
   expectations. report-s1 enters RELEASE_DELTAS for the first time. The bedcc23 capture stays
   BYTE-FROZEN as designed. */
/* 2026-08-24 im-arc T4 fold — TWO FURTHER AUTHORIZED DELTAS, report-s5 and the front-page slice
   that contains it. §5 publishes the calculator's own live readings (the §5–§7 bridge cost and
   margins, and the low-utilization comparison), and the fold moved every one of them under
   tests/fixtures-t4-declared-delta.json. Confirmed by the compiled runtime extractor at
   DUMP_PARITY_HASHES=1: EXACTLY report-s5, report-s6 and front-page move; every other id is byte-identical to
   its prior expectation, and the bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-08-27 T5 ROUND 6 — TWO AUTHORIZED DELTAS, report-s5 and the front-page slice that
   carries it. Round 5 found three self-contradictory published figures live on the site, all
   three introduced by the T5 commit when the ARC engine work moved the readings and only some of
   the prose that quotes them was updated; a fourth (the §5 list-vs-mix delta) had drifted the
   same way unnoticed. §5 and the stress card are where those figures are published, so both
   slices move: the stress-card expander 59/64 -> 51/57, the ratified-prior default ~69% -> ~63%
   in the two places that still said 69, the §5 delta ~4.9 -> ~5.9 points, and the
   blinded-cross-check sentence rewritten because at ~63% both readings sit BELOW the 73.3%
   central figure instead of straddling it. Confirmed at DUMP_PARITY_HASHES=1: EXACTLY report-s5
   and front-page move; the other nine ids are byte-identical to their prior expectations, and
   the bedcc23 capture stays BYTE-FROZEN as designed. Each published digit is now pinned to its
   executed value, in both directions, by tests/fa-m6-b9.test.mjs. */
/* 2026-09-02 im-share-finalization — ONE AUTHORIZED DELTA, front-page ONLY. Eleven literal
   `\uXXXX` escapes in two methods-box <li> bodies are converted to the characters they always
   meant: em dash ×3, `×` ×4, `±` ×2, `≈` ×1, `η` ×1. Until now the transport served — and the
   page displayed — backslash-u text, four of them inside the executed cost identity
   (`C = C_out + 15 × (0.40 + 0.60 × 0.05) × C_in`) and two inside the ±50% prefill sensitivity
   clause. This delta is DELIBERATELY visible to the transport: the whole point is that the
   characters a reader receives change, so a connector consumer gets the same repaired text the
   page does. No sentence gained, lost or reordered a word, and no computed value moved — the WIDE
   render-parity hashes are unchanged and were re-executed. Confirmed by the compiled runtime
   extractor at DUMP_PARITY_HASHES=1: EXACTLY front-page moves (norm and raw); report-s1..s10 are
   byte-identical to their prior expectations, including all nine earlier declared deltas, because
   the methods box sits outside the §1..§10 slices. The bedcc23 capture stays BYTE-FROZEN as
   designed. */
/* 2026-09-02 im-share-finalization, SECOND AUTHORIZED DELTA — AMENDED the same day after GPT Pro
   review pr-20260902T175643Z-034d27 found the first correction incomplete (BLOCKER 1): the sentence
   fixed its opening and left "changing only to the $3/$15 standard tariff FROM SEP 1" intact, which
   asserts the very transition the correction says never happened. It now reads as an explicit
   counterfactual sensitivity with the cancellation stated, so report-s5 and front-page move once
   more for the same reason and no other slice does.
   (original delta, the author's note) — report-s5 and
   the front-page slice that carries it. The Sonnet-class line stopped promising readers a September
   price increase that was cancelled: Anthropic made the $2/$10 rate PERMANENT on 2026-08-10 and the
   2026-09-01 step to $3/$15 never took effect, verified at the primary source (the pricing docs say
   the increase "will not occur"; the launch post carries an Edit of 2026-08-10). The line now reads
   "$2/$10 standing tariff (made permanent 2026-08-10; the September 2026 step to $3/$15 was
   cancelled)". NO PRICE MOVED — the preset was always $2/$10, and every WIDE render-parity hash is
   unchanged and was re-executed. Confirmed by the compiled runtime extractor at
   DUMP_PARITY_HASHES=1: EXACTLY report-s5 and front-page move (norm and raw); the other nine ids
   are byte-identical to their prior expectations. The bedcc23 capture stays BYTE-FROZEN. */
/* 2026-09-09 im-release-edit — THE LANGUAGE EDITION. EIGHT AUTHORIZED DELTAS: report-s1, s2, s3,
   s5, s6, s7, s10 and front-page (the author's approval of 2026-09-09; an
   unpublished release decision; an unpublished work order
   of 2026-09-08, its section 9).
   This is the largest declared delta this gate has carried, and it SHOULD be: the release edit
   rewrites the site under one canonical vocabulary and settles seven result-identity conflicts in
   the source, so transport text moves wherever reader-facing text moved. What did NOT move is the
   proof that the edit stayed inside its scope — report-s4, report-s8 and report-s9 are byte-
   identical to their prior expectations on both the normalized and raw slices, and those are
   exactly the three sections the edit did not touch. NO NUMBER, source quotation or evidence-label
   value changed anywhere except in the four settled provider-card identity conflicts, each of
   which is recorded with its losing and kept text in
   reports/im-release-edit-2026-09-09/evidence/bq2120-settlements.json.
   Verified through the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build.
   The bedcc23 capture stays BYTE-FROZEN as designed — its whole value is predating the markup. */
/* 2026-09-10 im-release-edit-r2 — ONE FURTHER AUTHORIZED DELTA, front-page only, and it is a
   RESTORATION (an adjudication of a research review on 2026-09-10, taken without a separate
   decision step). The Fable 5 round-3 estimate card's companion figure goes back to "≈80% at
   list" from the "≈76% at list" that db73816 wrote into it on 2026-08-24 — six days AFTER the
   deploy that still serves 80. It is a QUOTED estimator reading, not an engine output, and all
   three witnesses say 80: the deployed bytes at faf6bec, research/changelog.md:135 where the face
   was installed, and site/engine.js:1117, the registry entry the calculator loads. So the transport
   text moves BACK to what the live connector already serves, and no published number moves.
   Verified through the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build:
   EXACTLY front-page moves (norm and raw). report-s1 through report-s10 are byte-identical to their
   prior expectations — including report-s5, and that is not an accident: the estimate cards were
   hoisted out of §5 to the top of the page on 2026-08-16, so a card-face edit lands in the
   front-page slice and nowhere else. Ten unmoved ids against one moved one is the proof this round
   touched a single figure. The bedcc23 capture stays BYTE-FROZEN. */
/* 2026-09-10 im-guard-fix — ONE FURTHER AUTHORIZED DELTA, front-page only, and this one moves a
   PUBLISHED FIGURE by owner ruling rather than moving prose around it. Ruling
   d-20260910-im-r3-lead-diagnostic-recompute (card q-im-r3-lead-diagnostic-designation, answered
   2026-09-10T16:09:47Z, option A): "recompute on all three surfaces and keep it recomputed". The
   GPT-5.6 Pro round-3 estimate card's lead-only diagnostic reads 78.89-85.37 % where it read
   80.48-86.47 %. The value is the engine's own sweep of that preset EXECUTED at the current
   defaults — 78.8931 / 80.7396 / 82.4246 / 83.9622 / 85.3653 across 0-4 months of lead at the
   undiscounted list tariff — not a figure read off any surface.
   THE CARD'S OWN STATED READINGS DO NOT MOVE: 83.1 % central and the 68-92 % span are its author's
   and are byte-untouched, which is precisely the distinction the ruling turns on. What settled it
   is that the author declared a lead range in MONTHS and never stated a percentage range at all.
   Verified through the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build:
   EXACTLY front-page moves (norm and raw); report-s1 through report-s10 are byte-identical to their
   prior expectations, INCLUDING report-s5. That is not luck and it is the same structural fact the
   2026-09-10 im-release-edit-r2 delta relied on: the estimate cards were hoisted out of §5 to the
   top of the page on 2026-08-16, so a card-face edit lands in the front-page slice and nowhere
   else. Ten unmoved ids against one moved one is the proof this round touched a single figure.
   The registry moved in the same commit and the face-vs-registry gate proves they moved TOGETHER;
   research/changelog.md carries the entry. The bedcc23 capture stays BYTE-FROZEN. */
/* 2026-09-12 release contradiction fix (P1) — FOUR AUTHORIZED DELTAS: report-s5,
   report-s6, report-s10 and the front-page slice that contains them. Release 3f89d63 published two
   readings of ONE comparison — 63-vs-93 in the §6 lead-in and 57-vs-93 in the procurement row three
   paragraphs below — and seven rounds of Astra xhigh review found that owner ruling
   d-20260910-im-adopt-fleet-rents-and-correct-grok's recomputation had been left half-applied across
   the served surface. What moved, and where:
     §6  the procurement row 57-vs-93 -> 63-vs-93 (the filed defect), and the Fleet row's
         "all 7 memory-feasible, 4 priced" -> all seven priced, three provisional.
     §5  the Sonnet paragraph's "four of them carry a registered price" -> all seven priced, three
         provisional. That is the WHOLE of §5's delta.
     §10 the Grok known-knowns line "$2/$0.50/$6 (disclosed)" -> "$2/$0.30/$6": the ruling moved
         cacheReadMult 25 -> 15, so 15% of $2 is $0.30.
     front-page  all of the above, plus three edits that live OUTSIDE every report-sN slice and
         therefore move this id alone: the subtitle's lead-adjusted reading 63% -> 68%
         (site/index.html:60); the methods box's input-side cost share ~70.1% -> ~70.5% and its
         prefill sensitivity ±14.3 -> ±14.9 points (:100); and the stress case's public-rate-card
         reproducibility claim (:313), which stopped being true when three rents became declared
         provisional judgments.
   NB the methods-box pair was filed under §5 in this note's first draft. It is not in §5: the slicer
   cuts sections at their <h3 id="sN"> headings, §1 opens well below line 100, so :100 belongs to the
   front-page slice only. Caught by the round-10 review (A1) — the same misattribution class this leg
   has been corrected for three times, and the hashes were never implicated.
   EVERY replacement figure was MEASURED by executing site/engine.js, not copied: planning baseline
   57.88142929759557 effective / 62.988305995262095 at list, lead-adjusted 67.99680695167343,
   fleetRenderable 7 of 7 at weight share 1, input share 70.5373073367345, sensitivity
   14.854652831097416 points, grok cacheReadMult 15.
   Executed with DUMP_PARITY_HASHES=1 after a fresh MCP build: EXACTLY report-s5, report-s6,
   report-s10 and front-page move (norm and raw); s1, s2, s3, s4, s7, s8 and s9 are byte-identical to
   their prior expectations, and the bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-12 im-default-window-and-mcp-discrepancy — ONE AUTHORIZED DELTA, front-page ONLY (owner voice note
   note-20260912T180812Z-c9eaac; bq-2345; bq-2334; the Astra round-2 fold). Extraction diff old-vs-new through the
   COMPILED runtime extractor (mcp-server/dist/reports.js htmlToText, release stamp canonicalized) against f13afda:
   727 lines before and 727 after, and exactly SIX lines replaced, none added or removed:
     (1) the standfirst says the calculator opens on the GPT-5.6 Pro settings unless the reader chooses another
         default, and dates the stated 83.1% to this calculator's reading of 2026-08-07;
     (2) the GPT-5.6 Pro card's honest-gap paragraph: its public-rate stress case reads 62.99%, the object the
         2026-08-06 proposal defined (this page's rents, 50% occupancy, list-only billing); the 72.19% it
         replaces had measured the estimate's own vector at public rents instead;
     (3) its 'Which vintage is where' paragraph names the page's built-in opening state and gives the gap's actual
         cause (the author worked 83.1% from the 2026-08-07 engine's 79.65% reading; two later calculator changes
         moved the unchanged settings);
     (4)-(6) each of the three load-op rows (GPT-5.6 Pro, Fable 5, stress case) gains its 'Set as default' control
         label, and the GPT-5.6 Pro row names the page's built-in opening state.
   The new #win-head and #out-calc containers are EMPTY in the static bytes (app.js fills them), so they add
   nothing to transport text. Executed with DUMP_PARITY_HASHES=1 after a fresh MCP build: EXACTLY front-page
   moves (norm and raw); report-s1..s10 are byte-identical to their prior expectations, and the bedcc23
   capture stays BYTE-FROZEN as designed. Line-level evidence:
   orchestration/backlog-recovery/day-2026-07-28/reports/im-default-window-2026-09-12/evidence/front-page-text-delta.json */
  // 2026-09-20 im-vet-six-repairs — DECLARED RELEASE DELTA, program bq-2835, the six outside-reading findings.
  // This IS a content delta and is declared as one: the two registry repairs (E1 the Trainium
  // withdrawal, E2 the TPU numerator) move published figures across §5, §6, §7 and §10; E3 corrects the
  // input-side share and links a new reconstruction annex; E4 rewrites both estimate cards around
  // the vector that runs; and the N1 vocabulary release edit gives each idea one name on the page's
  // own voice (enforced from here on by tests/vocabulary-consistency.test.mjs). The connector's
  // report text is EXTRACTED from site/index.html, so it moves with the page by construction — which
  // is exactly the case style/VOCABULARY.md §6 says must be re-declared rather than re-captured.
  // Minted from executed values with DUMP_PARITY_HASHES=1, never guessed. The bedcc23 capture stays
  // BYTE-FROZEN as designed; report-s1, s3 and s4 are byte-identical to their prior expectations.
/* 2026-09-20 im-vet-six-repairs — ONE FURTHER AUTHORIZED DELTA, front-page ONLY (program
   bq-2835, owner ruling d-20260920-im-replace-repo-then-publish-deploy). front-page's raw source
   is the WHOLE canonicalized site/index.html, so it carries every page edit including the ones
   already declared per section. The ten section ids were minted earlier in this same round and
   are byte-identical to their declared expectations; this entry declares what is left, and the
   whole of it is the six findings landing:
     * E4 — both estimate cards rewritten. Each now opens with "The vector that actually runs —
       round 3, the one the face quotes" and keeps its round-2 text below under an explicit
       "kept as history (2026-08-06)" heading, so the old analysis is visible as history instead
       of being overwritten. This is the largest part of the delta, ~20 lines.
     * N1/P1 — the vocabulary release, on surfaces outside §1..§10 that the section slices
       therefore never saw: the hero tile "Serving contribution margin" -> "Serving margin",
       "Blended effective price" -> "Effective price", "effective billings" -> "effective price",
       "at the undiscounted list tariff" -> "at the undiscounted list price", "paid-capacity
       occupancy" / "fleet occupancy" -> "utilization", "posture" -> "settings", and the stress
       preset "public-rate reproducibility floor" -> "planning baseline".
     * E1/E2 — the figures those repairs moved where the page quotes them outside the sections:
       ≈$6.49/Mtok -> ≈$5.99/Mtok, 74.06/77.20 -> 74.01/77.16.
     * E3 — the methods box's input-side figure and its new link to the reconstruction annex.
   No sentence gained a claim it did not have; the two cards gained a heading each and lost none
   of their round-2 text. Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1
   after a fresh MCP build, enumerated id by id rather than trusting the first failure: EXACTLY
   front-page moves (norm and raw); report-s1..s10 are byte-identical to their declared
   expectations, all of them. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-20 im-vet-six-repairs, ASTRA FOLD — ONE FURTHER AUTHORIZED DELTA, front-page ONLY.
   The Astra xhigh review of record requested changes on the repair commit and this is the fold.
   The page-text part of it is one sentence: the round-3 card explained 0.92 months as
   "integer-floored to one", and the floor of 0.92 is zero. It now says the convention it actually
   uses — rounded to the nearest whole month — and says out loud that the floor would be zero, so
   the correction is legible rather than quiet. The rest of the fold is engine, app and connector
   code (the withdrawal's disclosure on the exploration surfaces and in the coverage sentence, the
   E2 mixed-basis relabel, the E3 decode-evidence relabel, the restored r4 quotation and four
   renamed reader strings), and none of it sits inside a report section slice. Confirmed by the
   COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, enumerated id by
   id: EXACTLY front-page moves (norm and raw); report-s1..s10 are byte-identical to their
   declared expectations, all ten. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-20 im-vet-six-repairs ROUND 2 (completion-gate FAIL) — THREE AUTHORIZED DELTAS:
   report-s5, report-s7 and the front-page slice that contains them. The gate ruled that DISCLOSING
   E2's basis inconsistency is neither repairing it nor withdrawing the contribution, which is what
   the commission required, so the TPU coefficient moved off the mixed 0.521 onto 0.519 with both
   endpoints on ONE stated timing convention (output tokens per second per chip over total serving
   wall time at 1K-in/8K-out). Every published figure that rides on the default fleet moved the last
   fraction with it, and §5 and §7 are where those figures are published: the reference reading
   58.43 -> 58.41, its 35%-utilization counterpart 40.61 -> 40.59, the lead-adjusted pair
   68.41/54.88 -> 68.40/54.86, the dollar walk $1.35843 -> $1.35908 and $1.03218 -> $1.03268 with
   its 24.1-48.1% conversion -> 24.0-48.1%, the Amendment-3 debt span 47.61-61.30 (13.69 pp) ->
   47.54-61.28 (13.74 pp), the input-side share 72.45% -> 72.42%, the billable-cached-share span's
   low end 31.1% -> 31.0%, and the owned-TCO route citation 89.3 -> 89.2. NO SENTENCE CHANGED ITS
   CLAIM; every one of these is the same statement about a number the engine now computes slightly
   differently, and every one moved DOWNWARD or stayed put, which is what choosing the lower of two
   candidate bases must do. Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1
   after a fresh MCP build, enumerated id by id: EXACTLY report-s5, report-s7 and front-page move;
   the other eight ids are byte-identical to their declared expectations. The bedcc23 capture stays
   BYTE-FROZEN as designed.
   RE-MINTED ONCE MORE after rebasing onto im-repo-replacement's release package: that leg's own
   tariff-tail fix moves report-s10, and front-page contains both its edits and mine, so the two
   ids were re-derived from executed values on the MERGED tree rather than either side being
   kept. report-s5 and report-s7 are unchanged from the values above — the rebase did not touch
   what moved them. */
/* 2026-09-25 im-legibility-merge-enact-0925 (bq-3316, enacting the bq-1141 tri-model legibility merge) —
   THREE AUTHORIZED DELTAS: report-s5, report-s10 and front-page. PRESENTATION + COPY ONLY, no number moved.
     * report-s5: one phrase — "the ~58% public-evidence reference reading" -> "the ~58% planning baseline"
       (one name for the 58% reading, M3 builder half).
     * report-s10: the six provider summaries' membership clause in reader words — "renderable at declared
       serving topology" -> "fit their declared serving setup" (M11); the counts are unchanged and still
       bound to the live engine by tests/snapshots.test.mjs.
     * front-page: the one-sentence standfirst (M4) with the rest of it moved into the methods box, the
       methods box renamed and opening on the metric with the "Superseded readings" item moved VERBATIM to
       the changelog (the author's standing changelog rule), the estimate expanders' round-2 history moved verbatim to the
       changelog (M7), "stated range" / "estimators" (M12), the "Planning baseline" tile title and stress
       line (M3), static trigger labels (M10), the masthead links (M13), the footer split (M20), plus the two
       slices above.
   Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, enumerated id
   by id: EXACTLY report-s5, report-s10 and front-page move (norm and raw); the other eight ids are
   byte-identical to their declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-25 im-astra-pro-estimates-0925 (bq-3351; owner ruling
   d-20260925-im-astra-pro-estimates-category-and-drop-same-assumption-section) — TWO AUTHORIZED DELTAS:
   report-s10 and front-page. The §10 "Same-assumption scenario outputs" one-lens table is removed (its
   last text moved verbatim to the changelog) and the "Astra Pro estimates" sub-category is added: an
   intro, a chart container and fourteen generated cards whose every figure is astraProReplay of a
   recorded operating point (face == replay pinned by tests/astra-pro-estimates.test.mjs), plus one
   pointer sentence in the §10 intro. front-page is the whole page, so it carries exactly the report-s10
   change. Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build,
   id by id: EXACTLY report-s10 and front-page move (norm and raw); report-s1..s9 are byte-identical to
   their declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-26 im-legibility-astra-pass-and-remint-0926 (bq-3520; owner ruling
   d-20260926-margins-open-on-82-the-58-is-a-floor-from-public-data-not-an-estimate) — THREE AUTHORIZED DELTAS:
   report-s5, report-s6 and front-page. WORDS ONLY, no number moved: the ≈58% reading is named the PUBLIC-DATA FLOOR
   and framed as the owner ruled ("a bare minimum from public data known to be wrong, below which real margins cannot
   be, not an estimate").
     * report-s5: the verdict paragraph and its limits — "planning baseline" -> "public-data floor" (x6), the owner's
       framing on the ≈58% sentence, "Two limits keep this from being a central or verified estimate" -> "Two limits
       apply even to this floor", "moved it" -> "moved the floor", "reference reading of ~58%" -> "public-data floor of
       ~58%" (x2).
     * report-s6: "Where its 93% and this page's planning baseline actually differ" and its list-price sentence name the
       public-data floor.
     * front-page: the two slices above, plus the intro's relation item, the stress-test line and explainer, the tile
       title/aria-labels/trigger, the methods box's two input-side mentions, and one version-narration clause out
       ("and this sentence no longer claims it is", Astra A3 finding 13).
   Review-of-record r1 fold, same leg and day: report-s5 also separates the floor from the calculator's lower
   HYPOTHETICAL sensitivity readings ("The calculator can still produce lower readings under other assumptions or model
   forms; those are hypothetical sensitivities of the model, not observed margins"; "Two unresolved issues affect the
   calculator's reconstruction of this floor"; the 47.54–61.28% span "a model-form sensitivity, not a range of observed
   margins"; the utilization example "in a utilization sensitivity starting from the public-data floor's settings"), and
   front-page carries the same plus the methods box's billing and input-cost sensitivities framed the same way.
   Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, id by id: EXACTLY
   report-s5, report-s6 and front-page move (norm and raw); report-s1..s4 and s7..s10 are byte-identical to their
   declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-09-28 Sonnet 5.5 and Sol estimates (the author's note) — TWO AUTHORIZED DELTAS, report-s10 and the
   front-page slice that contains it. §10's Astra Pro estimates category gains two generated cards (Claude Sonnet 5.5 and
   GPT-6 Sol, each the calculator's result on its GPT-6 Astra Pro run's recorded inputs) and one byline sentence naming
   them. Confirmed by the compiled runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build: EXACTLY report-s10
   and front-page move (norm and raw); report-s1..s9 are byte-identical to their prior expectations, and the bedcc23
   capture stays BYTE-FROZEN as designed. Values updated at the leg's review-r1 fold (the byline now dates each model's
   release exactly); the same two ids, and only they, moved again. */
/* 2026-09-30 im-floor-scenario-release-bq3933-0930 (bq-3933; owner ruling
   d-20260930-inference-margins-floor-tile-becomes-a-public-data-scenario, block B of card q-im-floor-wording-2026-09-28;
   Polaris ruling p-20260930-im-floor-release-carries-block-b-phrases-into-the-four-places-the-count-missed) — THREE
   AUTHORIZED DELTAS: report-s5, report-s6 and front-page. WORDS ONLY, no number moved: the ≈58% reading is renamed the
   PUBLIC-DATA SCENARIO and its guarantee wording takes block B's approved copy ("a model result under public-data
   assumptions, not a guaranteed minimum for actual margins").
     * report-s5: block B places 5 and 10c-10e — the conclusion sentence, "the scenario's settings span", "the calculator's
       reconstruction of this scenario", "which moved the reading from about 51% to about 58%" — and the rename.
     * report-s6: place 10f ("(the scenario reads about 58%") and the rename.
     * front-page: the two slices above, plus places 1-3 and 6 (the intro's relation item, the stress-test line and its
       explainer), the tile's title, aria-labels and read-in-full trigger, the two glossary links' anchor
       (#public-data-scenario, the renamed glossary entry), and the methods box's mentions, renamed.
   Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, id by id: EXACTLY report-s5,
   report-s6 and front-page move (norm and raw); report-s1..s4 and s7..s10 are byte-identical to their declared
   expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-04 inference-margins-lane-1004 (bq-4610, the outside reviewer's verified defects on the live page) — FOUR
   AUTHORIZED DELTAS: report-s4, report-s7, report-s10 and front-page. WORDS ONLY, no number moved.
     * report-s4: the Rubin table row and the §4 Rubin paragraph no longer say InferenceX has no Rubin result; they date
       that to the 2026-07-15 dive and say InferenceX has since posted preview Vera Rubin NVL72 results this page has
       not yet used, so the row stays a projection (two lines replaced, none added or removed).
     * report-s7: the Anthropic "first gross profit" note's 2026-08-23 premise ("the only retrievable text of that
       session is a published summary") is amended: the phrase is on the session recording; the conflict with
       SemiAnalysis's written record stands (one line replaced).
     * report-s10: the OpenAI RAISE passage restores the ~30%/~50% starting points, which are on the recording, with a
       dated note correcting the 2026-08-23 withdrawal (one line replaced).
     * front-page: the three slices above, plus the explorer note (the headline is computed from the scenario the
       calculator holds, not "at the central scenario preset"), the methods box's freshness sentence and the release
       line's data date (2026-10-01), and the two scenario anchors that now say "not published separately" in place of
       a [source] link (rendered by app.js, so absent from these static bytes).
   Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, id by id: EXACTLY
   report-s4, report-s7, report-s10 and front-page move (norm and raw); report-s1..s3, s5, s6, s8 and s9 are
   byte-identical to their declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-04 PUBLIC PROVENANCE CLEANUP — authorized text deltas for the front page
   and section 10 only. Private provenance references, estimate-card research-run labels,
   and comments were cleaned; no numeric claim changed. Values below were emitted by
   the compiled extractor after a fresh build. Every other slice remains unchanged,
   and the original captures remain frozen. */
/* Checked 2026-10-04 after a fresh build with DUMP_PARITY_HASHES=1: all eleven normalized
   and raw report hashes remain unchanged after editorial-comment cleanup; no number moved. */
/* 2026-10-06 the §10 provider hubs — TWO AUTHORIZED DELTAS: report-s10 and the front-page slice that contains it.
   Each §10 provider section now opens with a GENERATED hub (scripts/build-astra-pro-estimates.mjs), placed
   immediately before its July card: the selected current model's Astra Pro estimate, every figure
   canonicalReplay() of its recorded operating point (DeepSeek: no headline, a tier note instead; Moonshot: a
   metric notice), the inputs that estimate and the July replay set differently, and a label dating the July
   card as a dossier. The §10 intro sentence is rewritten to describe them, and the Zhipu card gains one dated
   correction sentence (its tariff did not change on 2026-09-19). No July card text was deleted or reworded.
   Confirmed by the COMPILED runtime extractor at DUMP_PARITY_HASHES=1 after a fresh MCP build, id by id:
   EXACTLY report-s10 and front-page move (norm and raw); report-s1..s9 are byte-identical to their declared
   expectations. The six §10 provider summaries are still present and still stripped exactly as before. The
   bedcc23 capture stays BYTE-FROZEN as designed. Values updated the same day when the dossier label's historical-band
   sentence became computed (today's July replay outside the dive's own band), which adds it to the Google hub; the
   same two ids, and only they, moved again. Updated once more at the review-r1 fold: the §10 intro sentence names
   DeepSeek as having no current estimate and says the paragraph above it describes the July dossiers, and the DeepSeek
   dossier label gains one engine-derived sentence (today's replay reading against the July card's "one of the lower
   estimates"); again exactly report-s10 and front-page moved. */
/* 2026-10-06 (second) a reader's pass on §10 — TWO AUTHORIZED DELTAS, report-s10 and the front-page slice that
   contains it. WORDS ONLY, no number moved. The §10 intro's case-study sentence now says it describes the July
   2026 dossier cards before it says Moonshot's is an output-token margin, and the generated Zhipu dossier label
   gains one sentence warning that the card's −153% sentence names a tariff change that did not happen (the card
   itself is byte-identical). Confirmed by the compiled runtime extractor at DUMP_PARITY_HASHES=1 after a fresh
   MCP build: EXACTLY report-s10 and front-page move (norm and raw); report-s1..s9 are byte-identical to their
   declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-07 queued research incorporated — TWO AUTHORIZED DELTAS, report-s8 and the front-page slice that
   contains it. WORDS ONLY, no number the calculator computes moved: §8 gains one dated paragraph on SemiAnalysis's
   2026-10-05 subscription estimates (subscriptions' share of Anthropic revenue and inference compute; plan gross
   margins at 100% and an assumed 20% utilization under an assumed 92% API margin and the piece's agentic workload; the plan-value gap with OpenAI),
   labelled as one analyst's model outputs at the subscription layer, every figure from that piece itself (no comparison
   to an earlier post). Confirmed by the compiled runtime extractor
   at DUMP_PARITY_HASHES=1 after a fresh MCP build: EXACTLY report-s8 and front-page move (norm and raw);
   report-s1..s7, s9 and s10 are byte-identical to their declared expectations. The bedcc23 capture stays
   BYTE-FROZEN as designed. */
/* 2026-10-09 the legibility pass — TWO AUTHORIZED DELTAS, report-s10 and the front-page slice that contains it.
   WORDS ONLY, no number the calculator computes moved: in §10 the superseded DeepSeek scenario range and the
   historical Zhipu analyst range no longer stand beside their headlines (each now says no current range is
   supplied; the earlier ones are in the changelog); on the front page the byline no longer narrates its revision
   dates, the estimate cards gain a shared heading and plain basis labels, and the cost chart is retitled. The dated
   2026-10-06 Zhipu correction stays. Confirmed by the runtime extractor at DUMP_PARITY_HASHES=1: EXACTLY report-s10
   and front-page move (norm and raw); report-s1..s9 are byte-identical to their declared expectations. The
   bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-11 the median rename (row bq-3528; the term authority's pair) — TWO AUTHORIZED DELTAS, report-s5 and the
   front-page slice that contains it. WORDS ONLY, no number the calculator computes moved: the §5 Sonnet-class line
   quotes the median at algorithmic lead 0 (~54%), which is the public-data scenario, and now says so where it said
   "the central scenario". Confirmed by the runtime extractor at DUMP_PARITY_HASHES=1: EXACTLY report-s5 and
   front-page move (norm and raw); report-s1..s4 and s6..s10 are byte-identical to their declared expectations. The
   bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-15 the estimate-card assumptions (row bq-3170) — ONE AUTHORIZED DELTA, front-page only. WORDS ONLY, no
   number the calculator computes moved: each estimate card gains three visible basis lines (scenario, not observed
   economics; its billing, lead and cost basis; its included fleet's normalized token weights), and the 72.42%
   input-share sentence is scoped to the public-data scenario's settings. Confirmed by the runtime extractor at
   DUMP_PARITY_HASHES=1: EXACTLY front-page moves (norm and raw); report-s1..s10 are byte-identical to their
   declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
/* 2026-10-15 the matched rented-versus-owned reference (row bq-1989-rc) — ONE AUTHORIZED DELTA, front-page only.
   The visible stress card becomes the fixed Opus public-data comparison: matched RENTED and OWNED readings, their
   signed difference, the shared effective denominator and a complete scope receipt, with the calculator link moved
   onto the card. No engine number moved. Confirmed by the runtime extractor at DUMP_PARITY_HASHES=1: EXACTLY
   front-page moves (norm and raw); report-s1..s10 are byte-identical to their declared expectations. The bedcc23
   capture stays BYTE-FROZEN as designed. */
/* 2026-12-11 the strategic-partner readings in §6 — TWO AUTHORIZED DELTAS, report-s6 and the front-page slice that
   contains it. WORDS ONLY, no number the calculator computes moved: the §6 sentence on the activated GPT-5.6 Pro
   strategic-partner scenario preset, which said it lands at ~83%, now gives both independently executed readings,
   ~87.09% at its default 3-month algorithmic lead and ~83.01% at zero algorithmic lead. Confirmed by the runtime
   extractor at DUMP_PARITY_HASHES=1: EXACTLY report-s6 and front-page move (norm and raw); report-s1..s5 and s7..s10
   are byte-identical to their declared expectations. The bedcc23 capture stays BYTE-FROZEN as designed. */
const RELEASE_DELTAS = {
  norm: {
    "report-s1":   "57ad77847b1305de6279828ab7cca40bb33c0567b2531302dde0700b80b0f903",  // 2026-09-09 im-release-edit: the framing paragraph names the page's own metric instead of borrowing the discourse's phrase, and 'warm GPU' becomes 'warm accelerator'
    "report-s3":   "a860fc1a78a6f99e90fcab19bf75ff74998f35dc14d6fffb446397d96bd390a4",  // 2026-09-23 im-share-ready-r2-0923, program bq-2998: folding the GPT Pro checkpoint pr-20260923T092854Z-f07d0e (prose only; executed, not quoted; evidence im-share-ready-r2-0923-work/pro/FOLD.md). // 2026-09-20 im-share-ready-0920, program bq-2998: the transfer-test statistic. §3 said the single-scalar test failed at "mean error 37%"; that mean averaged an INFERRED PROXY comparator (1,303 tok/s, a neutral read of DeepSeek's "60% of H100") in the Measured column alongside three benchmark measurements, and it was the closest row, so it made the failure look milder than the measurements support. §3 now says 47% across the three measured platforms. CONTENT delta, declared not re-captured.  // 2026-09-09 im-release-edit, Astra xhigh fold: the precision sentence goes back to naming the FLOPS rate and byte widths — the rewrite had turned processing capacity into per-token work, which are different quantities; and the H20/Ascend coefficients get their 'source-informed neutral' description back
    "report-s5":   "7975f8f50adeea5c9b33f3bd69166a43c1d1b18f7ff43abb96fa0dd3bd965e46",  // 2026-10-11: the median rename: the §5 Sonnet-class line quotes the lead-0 reading, so it says the public-data scenario (declared above RELEASE_DELTAS) | previous: e655287f3e510c6f | 2026-09-30 im-floor-scenario-release-bq3933-0930, bq-3933: the ≈58% is the public-data scenario, block B (declared in the block above RELEASE_DELTAS) | previous: ca6008bd6be8a1 | 2026-09-26 im-legibility-astra-pass-and-remint-0926, bq-3520: the ≈58% is the public-data floor (declared in the block above RELEASE_DELTAS) | previous: 35639290b18114d3… || earlier: 2026-09-25 im-legibility-merge-enact-0925, bq-3316: the bq-1141 legibility merge (declared in the block above RELEASE_DELTAS) | previous: 2026-09-20 im-repo-replacement, owner ruling d-20260920-im-replace-repo-then-publish-deploy (answer C on q-im-vetted-publish-deploy-share-2026-09-19, which authorises six written prose corrections to this frozen text): the cache-read serving cost stops being asserted and is stated as the analyst-set, unobserved figure the methods box already calls it. ONE sentence in this slice differs
    "report-s6":     "b1ccc3d9ed949e5a0ceef1177e7f5282a4eff70f0c2416e921d4324b875dd14e",  // 2026-12-11 the strategic-partner preset's §6 readings at both leads (declared above RELEASE_DELTAS) | previous: 00a0e2280c459b23 | 2026-09-30 im-floor-scenario-release-bq3933-0930, bq-3933: the ≈58% is the public-data scenario, block B (declared in the block above RELEASE_DELTAS) | previous: 61a42cadee3139 | 2026-09-26 im-legibility-astra-pass-and-remint-0926, bq-3520: the ≈58% is the public-data floor (declared in the block above RELEASE_DELTAS) | previous: fdf9668cd0bb2996… || earlier: 2026-09-23 im-share-ready-r2-0923, program bq-2998: folding the GPT Pro checkpoint pr-20260923T092854Z-f07d0e (prose only; executed, not quoted; evidence im-share-ready-r2-0923-work/pro/FOLD.md). // 2026-09-12 im-release-contradiction-fix, bq-2315 + ruling d-20260910-im-adopt-fleet-rents-and-correct-grok
    "report-s7":   "f19460dd3608365420c26932862f68dd2762c58d45587328c9596f551e4e1ce9",  // 2026-10-04 inference-margins-lane-1004, bq-4610: the Anthropic note's premise amended: the phrase is on the recording (declared above)
    "report-s10":   "dcedfd8a83b044524b805abf474cad2a5c63fc39e337896fee90f0674f303ac5" /* 2026-11-26 the fleet rule's corrected test (a leg leaves only when it cannot hold the model plus one full-length request): the xAI and Zhipu cards and their two §10 hub fleet rows are back on the pre-rule figures (≈63/≈91/≈19; ≈31), the hub rows byte-identical to the pre-rule page (regenerated by scripts/build-astra-pro-estimates.mjs); the changed sentences against the pre-rule page are ONLY the xAI card's closing rule sentence and the Zhipu card's summary and body, which now say which leg is capped and that the rule keeps it | previous: 2dd0cbb982d6be0b */ /* 2026-11-24 review round 2 fold: text diff against the committed 36f9b3f1 page executed (its text reproduced the previous pin) — the changed lines are ONLY the two generated §10 hub fleet rows, now saying the July side is today's replay | previous: 4f51502f28d19418 */ /* 2026-11-24 review round 1 fold: text diff against the previous pin executed (the old text reproduced it) — the changed lines are ONLY the §1 lever spreads (114/83), the xAI card's single-leg wording and the two narrowed 'mixes the page writes' sentences | previous: ec4b99354885d260 */ /* 2026-11-24: the owner's option A filters the grok and glm blends — the changed text lines are ONLY the Grok/GLM 5.2 card figures and fleet wording, the two §10 hub fleet lines and (front page) the §1 xAI valuation sentence; old text reproduced the previous pin before diffing | previous: c22a93422b2d3d47 */,  // 2026-10-09: the 2026-10-09 legibility pass: superseded and historical ranges no longer stand beside the §10 headlines (their record is in the changelog), the byline no longer narrates its own revision dates, the estimate cards carry a shared heading and their basis labels (declared above RELEASE_DELTAS) | previous: 821004236d20f3d9 | 2026-10-06 (second): §10 intro scope + Zhipu label note, words only (declared above RELEASE_DELTAS) | previous: 504560443fb58adb | 2026-10-06: the §10 provider hubs (declared in the block above RELEASE_DELTAS) | previous: 1cfaa2cadda8344f | 2026-10-04: private provenance references and estimate-card labels cleaned; no numeric claim changed.
    "front-page":   "f69d4bbda20cbfdd29876af8c8e40e1e42b116e17501d379445104abfb276ea4" /* 2026-12-11 the strategic-partner preset's §6 readings at both leads (declared above RELEASE_DELTAS) | previous: 96f4c8c38679cb29 */ /* 2026-11-26 the fleet rule's corrected test (a leg leaves only when it cannot hold the model plus one full-length request): the §1 lever sentence (99 / 72; ≈91 / ≈63 / ≈19) and the two §10 hub fleet rows are byte-identical to the pre-rule page again; against the pre-rule page the changed lines are ONLY the xAI card's closing rule sentence and the Zhipu card's summary and body (git diff 44a302cf of site/index.html: 3 lines) | previous: a45ff5f3432f356a */ /* 2026-11-24 review round 2 fold: text diff against the committed 36f9b3f1 page executed (its text reproduced the previous pin) — the changed lines are ONLY the two generated §10 hub fleet rows, now saying the July side is today's replay | previous: 2b8659bf9c2b1e94 */ /* 2026-11-24 review round 1 fold: text diff against the previous pin executed (the old text reproduced it) — the changed lines are ONLY the §1 lever spreads (114/83), the xAI card's single-leg wording and the two narrowed 'mixes the page writes' sentences | previous: 5f49c0c2bbd2f152 */ /* 2026-11-24: the owner's option A filters the grok and glm blends — the changed text lines are ONLY the Grok/GLM 5.2 card figures and fleet wording, the two §10 hub fleet lines and (front page) the §1 xAI valuation sentence; old text reproduced the previous pin before diffing | previous: dba4667eece6ca9a */ /* 2026-10-15: the matched rented-versus-owned reference (bq-1989-rc): the stress card's paired readings, denominator and scope receipt; previous: a613fb395fe3e7af */ /* 2026-10-15: the estimate-card assumptions (bq-3170): three basis lines on each card face and the 72.42% sentence scoped; previous: e176a0155b8e741e */ /* 2026-10-11: the median rename: the §5 Sonnet-class line quotes the lead-0 reading, so it says the public-data scenario; previous: 279cbfbb32029436 */ /* 2026-10-09: the 2026-10-09 legibility pass: superseded and historical ranges no longer stand beside the §10 headlines (their record is in the changelog), the byline no longer narrates its own revision dates, the estimate cards carry a shared heading and their basis labels; previous: 08c6316061e3d2e2 */ /* 2026-10-07: the dated SemiAnalysis subscription paragraph in §8; previous: ed86927d3d9155f3 */ /* 2026-10-06 (second): §10 intro scope + Zhipu label note; previous: 0083517e33cec8d6 */ /* 2026-10-06: the §10 provider hubs (declared in the block above RELEASE_DELTAS); previous: ad8271581fc5ee83 */ /* Re-pinned 2026-10-04: actor-neutral wording and complete sentences; visible numeric tokens unchanged; no number moved. */,  // 2026-10-04: private provenance references and estimate-card labels cleaned; no numeric claim changed.
    "report-s2":   "f995ed238d56b28e244652e93d044fd7a0dc1a995b71d056166acad72de78b30",  // 2026-09-09 im-release-edit: the heading stops calling the evidence base 'verified' — a word this page also uses for a result identity, and which the honesty gate polices as one
    "report-s4":   "2212aa3934552b4696bf68553f5264d63c496227359dd447fd42ad2014cd3cc5",  // 2026-10-04 inference-margins-lane-1004, bq-4610: Rubin: InferenceX has since posted preview results (declared in the block above RELEASE_DELTAS)
    "report-s8":   "eadc12a093da096871c6d36c419e050560d9238c6129e4cf2447f5be309774d7",  // 2026-10-07: the dated SemiAnalysis subscription paragraph (declared above RELEASE_DELTAS) | previous: b597df842128e2ad
    "report-s9":   "056f65e9d639de84f5f178c46efd226b52940f48c5de44b002829f6f032d97de",

  },
  raw: {
    "report-s1":   "4c855427c7a28fcfcafbb666bb7086772ba7081710c4191d6ee6e1761734882a",  // 2026-09-09 im-release-edit: the framing paragraph names the page's own metric instead of borrowing the discourse's phrase, and 'warm GPU' becomes 'warm accelerator' (raw slice)
    "report-s3":   "7cb860b1f7c36e3ac6e29de852fc4ca5491e185a515fef65d8cf80fe427ed21a",  // 2026-09-23 im-share-ready-r2-0923, program bq-2998: folding the GPT Pro checkpoint pr-20260923T092854Z-f07d0e (prose only; executed, not quoted; evidence im-share-ready-r2-0923-work/pro/FOLD.md) (raw). // 2026-09-20 im-share-ready-0920, program bq-2998: raw counterpart of the norm delta above.  // 2026-09-09 im-release-edit, Astra xhigh fold: the precision sentence goes back to naming the FLOPS rate and byte widths — the rewrite had turned processing capacity into per-token work, which are different quantities; and the H20/Ascend coefficients get their 'source-informed neutral' description back (raw slice)
    "report-s5":   "c2db5e62a3027ea501b259eab3e590e8c969351d16e11d165f17e600e922b3a4",  // 2026-10-11: the median rename: the §5 Sonnet-class line quotes the lead-0 reading, so it says the public-data scenario (declared above RELEASE_DELTAS) | previous: c4de9e5b272d4eeb | 2026-09-30 im-floor-scenario-release-bq3933-0930, bq-3933: the ≈58% is the public-data scenario, block B (declared in the block above RELEASE_DELTAS) | previous: 8d7ee5f1415be8 | 2026-09-26 im-legibility-astra-pass-and-remint-0926, bq-3520: the ≈58% is the public-data floor (declared in the block above RELEASE_DELTAS) | previous: db70a66b61b7472f… || earlier: 2026-09-25 im-legibility-merge-enact-0925, bq-3316: the bq-1141 legibility merge (declared in the block above RELEASE_DELTAS) | previous: 2026-09-20 im-repo-replacement, owner ruling d-20260920-im-replace-repo-then-publish-deploy (answer C on q-im-vetted-publish-deploy-share-2026-09-19, which authorises six written prose corrections to this frozen text): the cache-read serving cost stops being asserted and is stated as the analyst-set, unobserved figure the methods box already calls it. ONE sentence in this slice differs (raw slice)
    "report-s6":     "64af4dea05d2f130fb9a04f3ad73a2a3c269325e7e4c4b2aed6f90db4c350447",  // 2026-12-11 the strategic-partner preset's §6 readings at both leads (declared above RELEASE_DELTAS) | previous: bd47c6a555c8a981 | 2026-09-30 im-floor-scenario-release-bq3933-0930, bq-3933: the ≈58% is the public-data scenario, block B (declared in the block above RELEASE_DELTAS) | previous: 9141910ba36c8b | 2026-09-26 im-legibility-astra-pass-and-remint-0926, bq-3520: the ≈58% is the public-data floor (declared in the block above RELEASE_DELTAS) | previous: 765403d021eadf59… || earlier: 2026-09-23 im-share-ready-r2-0923, program bq-2998: folding the GPT Pro checkpoint pr-20260923T092854Z-f07d0e (prose only; executed, not quoted; evidence im-share-ready-r2-0923-work/pro/FOLD.md) (raw). // 2026-09-12 im-release-contradiction-fix, bq-2315 + ruling d-20260910-im-adopt-fleet-rents-and-correct-grok
    "report-s7":   "5f0f4b8534009be877907134d45aaa4f26da8a084b7d145797451c24bf074928",  // 2026-10-04 inference-margins-lane-1004, bq-4610: the Anthropic note's premise amended: the phrase is on the recording (declared above)
    "report-s10":   "ca460b97362461d3e6a3131146119bb2bde5f3258bf8627bbd6363dc4087cd7f" /* 2026-11-26 the fleet rule's corrected test (a leg leaves only when it cannot hold the model plus one full-length request): the xAI and Zhipu cards and their two §10 hub fleet rows are back on the pre-rule figures (≈63/≈91/≈19; ≈31), the hub rows byte-identical to the pre-rule page (regenerated by scripts/build-astra-pro-estimates.mjs); the changed sentences against the pre-rule page are ONLY the xAI card's closing rule sentence and the Zhipu card's summary and body, which now say which leg is capped and that the rule keeps it | previous: 60e5f479d9047e41 */ /* 2026-11-24 review round 2 fold: text diff against the committed 36f9b3f1 page executed (its text reproduced the previous pin) — the changed lines are ONLY the two generated §10 hub fleet rows, now saying the July side is today's replay | previous: 609a2472e749ad27 */ /* 2026-11-24 review round 1 fold: text diff against the previous pin executed (the old text reproduced it) — the changed lines are ONLY the §1 lever spreads (114/83), the xAI card's single-leg wording and the two narrowed 'mixes the page writes' sentences | previous: 18b80108b39a0879 */ /* 2026-11-24: the owner's option A filters the grok and glm blends — the changed text lines are ONLY the Grok/GLM 5.2 card figures and fleet wording, the two §10 hub fleet lines and (front page) the §1 xAI valuation sentence; old text reproduced the previous pin before diffing | previous: 846463503f1b47bd */,  // 2026-10-09: the 2026-10-09 legibility pass: superseded and historical ranges no longer stand beside the §10 headlines (their record is in the changelog), the byline no longer narrates its own revision dates, the estimate cards carry a shared heading and their basis labels (declared above RELEASE_DELTAS) | previous: c3c43ecd0965b7c3 | 2026-10-06 (second): §10 intro scope + Zhipu label note, words only (declared above RELEASE_DELTAS) | previous: 8bce745042757051 | 2026-10-06: the §10 provider hubs (declared in the block above RELEASE_DELTAS) | previous: bd5fcac4e82a04df | 2026-10-04: private provenance references and estimate-card labels cleaned; no numeric claim changed.
    "front-page":   "09f0cf1f2d968abcbbe59e3934f3c47cdde9dd99bc4d081fe6b2cfab9ffff83f" /* 2026-12-11 the strategic-partner preset's §6 readings at both leads (declared above RELEASE_DELTAS) | previous: 2575c0667ab25ac7 */ /* 2026-11-26 the fleet rule's corrected test (a leg leaves only when it cannot hold the model plus one full-length request): the §1 lever sentence (99 / 72; ≈91 / ≈63 / ≈19) and the two §10 hub fleet rows are byte-identical to the pre-rule page again; against the pre-rule page the changed lines are ONLY the xAI card's closing rule sentence and the Zhipu card's summary and body (git diff 44a302cf of site/index.html: 3 lines) | previous: b3e03ec49e488c31 */ /* 2026-11-24 review round 2 fold: text diff against the committed 36f9b3f1 page executed (its text reproduced the previous pin) — the changed lines are ONLY the two generated §10 hub fleet rows, now saying the July side is today's replay | previous: 740193f054179205 */ /* 2026-11-24 review round 1 fold: text diff against the previous pin executed (the old text reproduced it) — the changed lines are ONLY the §1 lever spreads (114/83), the xAI card's single-leg wording and the two narrowed 'mixes the page writes' sentences | previous: 6ff47959904840d2 */ /* 2026-11-24: the owner's option A filters the grok and glm blends — the changed text lines are ONLY the Grok/GLM 5.2 card figures and fleet wording, the two §10 hub fleet lines and (front page) the §1 xAI valuation sentence; old text reproduced the previous pin before diffing | previous: 5dbbdc50d0dcd1a3 */ /* 2026-10-15: the matched rented-versus-owned reference (bq-1989-rc): the stress card's paired readings, denominator and scope receipt; previous: 45a5a95eec36f060 */ /* 2026-10-15: the estimate-card assumptions (bq-3170): three basis lines on each card face and the 72.42% sentence scoped; previous: bb78934f93f19273 */ /* 2026-10-11: the median rename: the §5 Sonnet-class line quotes the lead-0 reading, so it says the public-data scenario; previous: e20d2c6c374624b5 */ /* 2026-10-09: the 2026-10-09 legibility pass: superseded and historical ranges no longer stand beside the §10 headlines (their record is in the changelog), the byline no longer narrates its own revision dates, the estimate cards carry a shared heading and their basis labels; previous: 3f011b60e74bd460 */ /* 2026-10-07: the dated SemiAnalysis subscription paragraph in §8; previous: 8c2ca3cdd262d740 */ /* 2026-10-06 (second): §10 intro scope + Zhipu label note; previous: c564aa9bba91647f */ /* 2026-10-06: the §10 provider hubs (declared in the block above RELEASE_DELTAS); previous: f97487bb04e84c8b */ /* Re-pinned 2026-10-04: actor-neutral wording and complete sentences; visible numeric tokens unchanged; no number moved. */,  // 2026-10-04: private provenance references and estimate-card labels cleaned; no numeric claim changed.
    "report-s2":   "25380a4bc9bbc210a96010be34320317a0199237064fd5c4401cc3356c97c337",  // 2026-09-09 im-release-edit: the heading stops calling the evidence base 'verified' — a word this page also uses for a result identity, and which the honesty gate polices as one (raw slice)
    "report-s4":   "05ac33c9bb38a07b2c55fd65dc9775dc0652d87d3047f200b10c58af1acc2ba8",  // 2026-10-04 inference-margins-lane-1004, bq-4610: Rubin: InferenceX has since posted preview results (declared in the block above RELEASE_DELTAS)
    "report-s8":   "4c272ea87f34b9632d02f86a40560cd007299d5dfaac0495cef93a1483251991",  // 2026-10-07: the dated SemiAnalysis subscription paragraph (declared above RELEASE_DELTAS) | previous: c3bf875465991c3e
    "report-s9":   "71adf45d67f9c3c6216157e3696d95cbf47dc914ece34d318e7b850688b9f23d",

  },
};
const expectNorm = (id) => RELEASE_DELTAS.norm[id] ?? capture.sections[id].textSha256;
const expectRaw  = (id) => RELEASE_DELTAS.raw[id]  ?? sidecar.sections[id].textRawSha256;

const SLICE_RE = /<h3 id="s(\d+)">([\s\S]*?)<\/h3>/g;
function sections(src) {
  const out = new Map();
  const heads = [...src.matchAll(SLICE_RE)];
  for (let i = 0; i < heads.length; i++) {
    const n = heads[i][1], start = heads[i].index;
    const next = i + 1 < heads.length ? heads[i + 1].index : src.indexOf("</section>", start);
    out.set(`report-s${n}`, src.slice(start, next === -1 ? src.length : next));
  }
  return out;
}
const SEC = sections(index);
/* The front-page slice is the WHOLE page, so it contains the footer's release-commit token — and
   deploy.sh rewrites that token BEFORE running the gates (release reproducibility: the suites must
   exercise the exact bytes that ship). Without canonicalizing it, this parity assertion is
   unsatisfiable on any real deploy and satisfiable only on a branch that never deploys, which is
   why it survived on the dev line and failed on master's first release run. Same treatment, and
   same wording, as the render-parity presentation freeze: treat that ONE provenance token as a
   parameter of the frozen page, while every surrounding byte remains pinned. The ten report-sN
   slices do not contain the footer and are untouched by this. */
const CANON_STAMP = '<span id="release-commit">0d2f84c</span>';
const canonIndex = index.replace(/<span id="release-commit">[^<]+<\/span>/, CANON_STAMP);
const rawOf = (id) => (id === "front-page" ? canonIndex : SEC.get(id));

/* Authorized-delta minting aid: DUMP_PARITY_HASHES=1 prints each id's computed norm/raw hashes
   so a DECLARED release delta can be written from executed values, never guessed. */
if (process.env.DUMP_PARITY_HASHES) {
  for (const id of Object.keys(capture.sections)) {
    const src = rawOf(id);
    console.log(`${id} norm=${sha(norm(nodeHtmlToText(src)))} raw=${sha(nodeHtmlToText(src))}`);
  }
}

test("U-16 the Node and Worker htmlToText bodies are byte-identical (the two runtime extractors cannot diverge)", () => {
  const a = bodyOf(nodeSrc, "export function htmlToText(html: string): string {");
  const b = bodyOf(workerSrc, "export function htmlToText(html: string): string {");
  assert.equal(a, b, "the Worker override drifted from its Node original — re-sync overrides/ with ../src");
  assert.ok(a.includes("report-section"), "the class-scoped <summary> strip is missing from htmlToText");
});

test("U-16 normalized MCP text is byte-identical to the bedcc23 capture for all eleven ids", () => {
  const ids = Object.keys(capture.sections);
  assert.equal(ids.length, 11, "the capture must cover report-s1..s10 and front-page");
  for (const id of ids) {
    const src = rawOf(id);
    assert.ok(src !== undefined, `${id}: no source slice — the #report structure changed shape`);
    assert.equal(sha(norm(nodeHtmlToText(src))), expectNorm(id),
      `${id}: normalized MCP text moved. The report markup may only change in ways the transport cannot see.`);
  }
});

test("U-16 RAW MCP text is byte-identical to the re-derived bedcc23 sidecar for all eleven ids", () => {
  for (const id of Object.keys(sidecar.sections)) {
    assert.equal(sha(nodeHtmlToText(rawOf(id))), expectRaw(id),
      `${id}: raw MCP text moved — a whitespace-only change the normalized assertion cannot see.`);
  }
});

test("U-16 the capture's indexHtmlSha256 is PROVENANCE, not an assertion input", () => {
  /* It records which revision the text was captured from. site/index.html has legitimately moved
     since (UX-A's aria-haspopup re-mint, and this leg's report restructure), so asserting equality
     here would fail for a reason that has nothing to do with MCP text — and "fixing" it by
     re-capturing would destroy the only thing the fixture is for: predating the markup. */
  assert.equal(capture.commit, "bedcc23252c605ce2dad57f4805195ff43eec6d6");
  assert.equal(sidecar.indexHtmlSha256, capture.indexHtmlSha256, "the sidecar must be derived from the SAME revision as the capture");
  assert.notEqual(sha(index), capture.indexHtmlSha256, "index.html is expected to have moved since capture — the text, not the file, is what is pinned");
});

test("U-16 exactly ten report summaries are stripped, and the six §10 provider summaries survive", () => {
  const STRIP = /(<details\b[^>]*\bclass\s*=\s*["'][^"']*\breport-section\b[^"']*["'][^>]*>\s*)<summary\b[^>]*>[\s\S]*?<\/summary>/gi;
  assert.equal([...index.matchAll(STRIP)].length, 10,
    "the class-scoped strip no longer matches exactly ten report summaries — markup drift would silently change transport text");
  const s10 = nodeHtmlToText(rawOf("report-s10"));
  for (const name of ["OpenAI — GPT-5.6 Sol", "Google — Gemini 3.1 Pro", "xAI — Grok 4.5",
                      "DeepSeek — V4 Pro", "Zhipu / Z.ai — GLM 5.2", "Moonshot — Kimi K2.7 Code"]) {
    assert.ok(s10.includes(name), `§10 lost the provider dossier summary "${name}" — the strip is not class-scoped`);
  }
  assert.ok(!nodeHtmlToText(index).includes("Expand this section"), "disclosure chrome leaked into MCP transport text");
});

test("U-16b NEGATIVE CONTROL: with the strip disabled, parity MUST fail", () => {
  /* Reproduces the pre-strip helper by removing exactly the one added replacement, so this control
     tracks the real implementation instead of a hand-written imitation of it. */
  const stripless = (html) => {
    let s = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
    s = s.replace(/<(td|th)[^>]*>/gi, " | ");
    s = s.replace(/<\/?(h[1-6]|p|div|section|article|li|ul|ol|table|tr|thead|tbody|blockquote|header|footer|details|summary|figure|figcaption|pre)[^>]*>/gi, "\n");
    s = s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
    s = s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
         .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
         .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
         .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
    return s.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const differing = Object.keys(capture.sections)
    .filter((id) => sha(norm(stripless(rawOf(id)))) !== capture.sections[id].textSha256);
  assert.equal(differing.length, 11,
    "the strip is not load-bearing: without it the text should differ on ALL eleven ids. If this control passes vacuously the parity test above proves nothing.");
  assert.ok(stripless(rawOf("report-s1")).includes("Expand this section"),
    "the control does not reproduce the leak it exists to demonstrate");
});
