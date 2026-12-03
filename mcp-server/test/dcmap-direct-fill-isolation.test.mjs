/* bq-6048 (DESIGN-fill §3 'The fill artifact', §7 Economics/MCP, §10 A3): the unreviewed direct fill travels as a
   companion BESIDE the reviewed release (releases/direct-fill/<fill_release_id>/ plus the release's .FILL pointer),
   and the economics/MCP loader is not changed. This file materializes the synthetic production-shaped release, writes
   a companion bound to it (the shared fixture dc-map/site/test/direct-fill-fixture.mjs: a fill on test-alpha, one of
   its values held back by a reviewed row, and a fill-only site with a pin), and drives EVERY datacenter tool. No
   response may carry a fill atom id, the fill-only slug, the fill label, or any fill key.

   Its own process and its own release directory, as the layer pins one release for the life of a process. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSyntheticRelease, materializeRelease, scenarioBundle, replacementBundle } from "./dcmap-scenario-fixture.mjs";
import { directFillDoc, writeFillCompanion, FILL_MARKERS } from "../../dc-map/site/test/direct-fill-fixture.mjs";

const MCP = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const RELEASES = resolve(MCP, ".dcmap-test-releases", "direct-fill-isolation");
const built = materializeRelease(RELEASES, buildSyntheticRelease());
const companion = writeFillCompanion(RELEASES, built.release_id,
  directFillDoc(built.release_id, { reviewedSlug: "test-alpha", reviewedCapacityId: "ev-test-alpha-capacity" }));
process.env.DCMAP_RELEASES = RELEASES;
delete process.env.DCMAP_RELEASE_ID;

const { connectInMemory, sc } = await import("./harness.mjs");
const h = await connectInMemory();
test.after(async () => { await h.close(); });

const bundle = () => scenarioBundle(built.release_id);
const CALLS = [
  ["list_datacenters", {}],
  ["list_datacenters", { include_components: true }],
  ["list_datacenters", { query: "fill" }],
  ["get_datacenter", { site_id: "test-alpha" }],
  ["get_datacenter", { site_id: "fill-only-fixture" }],
  ["datacenter_schedule", { site_id: "test-alpha" }],
  ["datacenter_stakeholders", { site_id: "test-alpha" }],
  ["datacenter_stakeholders", { site_id: "fill-only-fixture" }],
  ["list_scenario_space", {}],
  ["price_token_from_site", { scenario: bundle() }],
  ["rank_datacenters", { comparison: bundle().comparison, scenarios: [bundle(), replacementBundle(built.release_id)] }],
  ["datacenter_impact", { baseline: bundle(), replacement: replacementBundle(built.release_id) }],
];

test("the companion is really on disk beside the release the server opens", async () => {
  assert.ok(existsSync(resolve(companion.dir, "direct-fill.json")), "no companion was written, so this file proves nothing");
  assert.ok(existsSync(resolve(RELEASES, "direct-fill", `${built.release_id}.FILL`)));
  const listed = sc(await h.call("list_datacenters", {}));
  assert.equal(listed.release_id, built.release_id, "a different release answered");
  assert.ok(listed.data && listed.data.sites.length > 0, "the release did not open: this would be the refusal path");
});

test("every datacenter tool path answers with no fill atom id, fill-only site, fill label or fill key", async () => {
  for (const [tool, args] of CALLS) {
    const result = await h.call(tool, args);
    const text = JSON.stringify(result), asked = JSON.stringify(args);
    // list_scenario_space is the margins registry's discovery tool; its `datacenters` block names the open release
    if (tool !== "list_scenario_space") assert.equal(sc(result).release_id, built.release_id, `${tool} answered from another release`);
    else assert.ok(text.includes(built.release_id), "the discovery tool did not reach the open release");
    // a request naming the fill-only slug is echoed in its not-found sentence; that echo is the caller's own word
    for (const marker of FILL_MARKERS.filter((m) => !asked.includes(m))) assert.ok(!text.includes(marker), `${tool} ${JSON.stringify(args).slice(0, 60)} carries ${marker}`);
  }
});

test("the fill-only site does not exist for the reviewed layer", async () => {
  const absent = sc(await h.call("get_datacenter", { site_id: "fill-only-fixture" }));
  assert.equal(absent.status, "not-found");
});
