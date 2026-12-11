// bq-3446: exercise the registered MCP tools against a valid, exact-release fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { connectInMemory, sc, text } from "./harness.mjs";
import { buildSyntheticRelease, materializeRelease } from "./dcmap-scenario-fixture.mjs";

const hash = (s) => "sha256:" + createHash("sha256").update(s).digest("hex");
const built = buildSyntheticRelease();
const siteData = JSON.parse(built.artifacts["site-data.json"]);
const detailed = siteData.sites.find((site) => site.slug === "test-alpha");
detailed.evidence_by_field.audit_padding = [{ ...detailed.coordinates, disposition: "adjudicated",
  value: { audit_padding: "synthetic evidence detail ".repeat(6000) } }];
const template = siteData.sites.find((site) => site.slug === "test-beta");
for (let i = 0; i < 6; i++) {
  const site = structuredClone(template);
  site.slug = `page-campus-${i}`;
  site.presentation_campus_id = site.slug;
  site.name = `Synthetic pagination campus ${i}`;
  siteData.sites.push(site);
}
built.artifacts["site-data.json"] = JSON.stringify(siteData);
// Re-mint every artifact's release id and manifest digest; never impersonate the base release.
const releaseId = "rel-" + hash(JSON.stringify(built.artifacts)).slice(7, 31);
const manifest = JSON.parse(built.manifest);
manifest.release_id = releaseId;
for (const [name, bytes] of Object.entries(built.artifacts)) {
  const artifact = JSON.parse(bytes);
  artifact.release_id = releaseId;
  built.artifacts[name] = JSON.stringify(artifact);
  manifest.artifacts[name] = hash(built.artifacts[name]);
}
built.manifest = JSON.stringify(manifest);
built.release_id = releaseId;
const releases = resolve(import.meta.dirname, "../.dcmap-test-releases/catalogue-size");
materializeRelease(releases, built);
process.env.DCMAP_RELEASES = releases;
delete process.env.DCMAP_RELEASE_ID;
const h = await connectInMemory();
test.after(() => h.close());

const sections = ["models", "perspectives", "traffic_profiles", "margin_buckets", "override_bounds",
  "reports", "fleets", "company_models", "dc_registry", "coverage_ledgers", "evidence_schema",
  "rent_quotes", "planning_policy", "tco_default_bands", "regions", "sections_schema", "band_schema",
  "defaults", "metric_definition"];
const budget = 45_000; // Characters; under Claude Code's measured 50,000-char inline cutoff for MCP results.

test("default discovery is a bounded, navigable overview with honest labels", async () => {
  const result = await h.call("list_scenario_space", {});
  const data = sc(result);
  assert.ok(!result.isError);
  assert.ok(JSON.stringify(data).length < budget, "default discovery exceeds the character budget");
  assert.equal(data.catalogue_section, "overview");
  for (const section of [...sections, "datacenters", "all"]) assert.ok(data.available_sections.includes(section));
  assert.ok(data.models.some((m) => m.id === "custom" && m.unsourced_scratch));
  assert.ok(data.perspectives.some((p) => p.kind === "lens"));
  assert.ok(data.reports.some((r) => r.id === "front-page"));
  assert.equal(data.datacenters.status, "ok", "the size test must exercise a successful release");
  assert.equal(data.datacenters.release_id, releaseId);
  assert.ok(text(result).startsWith(data.sentence));
  assert.ok(data.selection_receipt && data.claims_sidecar.length > 0);
});

test("explicit registry sections retain exact values and omit unrelated catalogue blocks", async () => {
  const full = sc(await h.call("list_scenario_space", { section: "all" }));
  for (const section of sections) {
    const result = sc(await h.call("list_scenario_space", { section }));
    assert.deepEqual(result[section], full[section], `${section} no longer matches the full registry`);
    assert.equal(result.catalogue_section, section);
    for (const other of [...sections, "datacenters"].filter((key) => key !== section)) {
      assert.equal(result[other], undefined, `${section} carries unrelated ${other}`);
    }
    assert.ok(JSON.stringify(result).length < budget, `${section} exceeds the character budget`);
  }
});

test("datacenter discovery lists schema selectors and returns each producer schema unchanged", async () => {
  const full = sc(await h.call("list_scenario_space", { section: "all" })).datacenters;
  const overview = sc(await h.call("list_scenario_space", { section: "datacenters" }));
  assert.ok(overview.datacenters.schemas === undefined, "default datacenter discovery embeds all schemas");
  assert.deepEqual(overview.datacenters.accepted_ids, full.accepted_ids);
  assert.deepEqual(overview.datacenters.compatibility, full.compatibility);
  assert.ok(JSON.stringify(overview).length < budget);
  for (const schema of overview.datacenters.available_schemas) {
    const result = sc(await h.call("list_scenario_space", { section: "datacenters", datacenter_schema: schema }));
    const expected = full.schemas.tools[schema] ?? full.schemas[schema];
    assert.deepEqual(result.datacenters.schemas,
      full.schemas.tools[schema] ? { tools: { [schema]: expected } } : { [schema]: expected });
    assert.ok(JSON.stringify(result).length < budget, `${schema} exceeds the character budget`);
  }
});

test("discovery publishes its section schema and refuses unknown or inconsistent selectors", async () => {
  const tool = (await h.client.listTools()).tools.find((t) => t.name === "list_scenario_space");
  assert.ok(tool.inputSchema.properties?.section, "discovery does not advertise section selection");
  assert.ok(tool.inputSchema.properties.section.enum.includes("overview"));
  for (const args of [{ section: "typo" }, { datacenter_schema: "get_datacenter" },
    { section: "models", datacenter_schema: "get_datacenter" },
    { section: "datacenters", datacenter_schema: "typo" }]) {
    const result = await h.call("list_scenario_space", args);
    assert.equal(result.isError, true, `accepted invalid selectors ${JSON.stringify(args)}`);
  }
});

test("datacenter default pages are small, lossless, and retain full-registry coverage totals", async () => {
  const all = sc(await h.call("list_datacenters", { limit: 100 }));
  assert.equal(all.status, "ok");
  assert.equal(all.data.sites.length, 8, "the fixture must exceed the new default page");
  let page = sc(await h.call("list_datacenters", {}));
  const ids = [];
  do {
    assert.equal(page.status, "ok");
    assert.ok(page.data.sites.length <= 3, "default page contains more than three sites");
    assert.ok(JSON.stringify(page).length < budget);
    assert.equal(page.release_id, releaseId);
    assert.equal(page.data.coverage.total_matching_details, all.data.coverage.total_matching_details);
    assert.deepEqual(page.data.capacity, all.data.capacity, "pagination changed the full-filter capacity total");
    ids.push(...page.data.sites.map((site) => site.slug));
    if (!page.data.next_cursor) break;
    page = sc(await h.call("list_datacenters", { cursor: page.data.next_cursor }));
  } while (true);
  assert.deepEqual(ids, all.data.sites.map((site) => site.slug));
  assert.equal(new Set(ids).size, ids.length);
  const tool = (await h.client.listTools()).tools.find((t) => t.name === "list_datacenters");
  assert.equal(tool.inputSchema.properties.limit.default, 3);
  assert.equal(sc(await h.call("list_datacenters", { limit: 1 })).data.sites.length, 1);
  assert.equal(sc(await h.call("list_datacenters", { limit: 25 })).data.sites.length, 8);
});

test("even a single very large site lists as a summary, with full evidence available by id", async () => {
  const page = sc(await h.call("list_datacenters", { query: "test-alpha", limit: 1 }));
  assert.equal(page.status, "ok");
  assert.equal(page.data.sites.length, 1);
  assert.ok(JSON.stringify(page).length < budget, "one site's evidence still overflows the listing");
  const summary = page.data.sites[0];
  assert.ok(!("evidence_by_field" in summary), "listing returned full evidence instead of a summary");
  assert.ok(!("gaps" in summary) && !("schedule" in summary));
  const detail = sc(await h.call("get_datacenter", { site_id: summary.slug }));
  assert.equal(detail.status, "ok");
  assert.ok(detail.data.site.evidence_by_field.audit_padding[0].value.audit_padding.length > 100_000);
  for (const [key, value] of Object.entries(summary)) assert.deepEqual(value, detail.data.site[key], key);
});
