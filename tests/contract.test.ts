// Read-only queries against a real server. Skipped unless STASH_URL and STASH_API_KEY are set.
import { describe, expect, it } from "vitest";
import { convertSavedFilter } from "../src/core/saved-filter";
import { entitySource, withFacets, type EntityKind } from "../src/core/source";
import { StashClient, type Transport } from "../src/core/stash";

const url = process.env.STASH_URL ?? "";
const apiKey = process.env.STASH_API_KEY ?? "";

const transport: Transport = async (target, key, body) => {
  const response = await fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json", ApiKey: key },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

describe.skipIf(!url || !apiKey)("real server", { timeout: 60_000 }, () => {
  const client = new StashClient({ url, apiKey }, transport);

  it("lists scenes, with every facet", async () => {
    const all = await client.findScenes({ perPage: 2 });
    expect(all.scenes).toHaveLength(2);
    for (const facets of [
      { minRating: 3 },
      { resolution: "FULL_HD" as const },
      { played: "no" as const },
    ]) {
      const some = await client.findScenes({ perPage: 1, sceneFilter: withFacets({}, facets) });
      expect(some.count).toBeLessThanOrEqual(all.count);
    }
  });

  it.each<EntityKind>(["performers", "studios", "tags", "groups"])(
    "lists %s and their scenes",
    async (kind) => {
      const { entities } = await client.findEntities(kind, "", 1, 1);
      if (!entities[0]) return;
      const source = entitySource(kind, entities[0]);
      const { count } = await client.findSceneRefs({ ...source, perPage: 1 });
      expect(count).toBeGreaterThan(0);
    },
  );

  it("runs every saved filter", async () => {
    for (const filter of await client.savedFilters()) {
      const converted = convertSavedFilter(filter.object_filter);
      expect(converted, `unsupported criteria in filter ${filter.id}`).toMatchObject({ ok: true });
      if (!converted.ok) continue;
      await client.findSceneRefs({
        perPage: 1,
        sceneFilter: converted.sceneFilter,
        sort: filter.find_filter?.sort ?? "date",
      });
    }
  });

  it("returns a signed stream URL", async () => {
    const { scenes } = await client.findSceneRefs({ perPage: 1 });
    const playback = await client.playback(scenes[0]!.id);
    expect(playback.streamUrl).toContain("signature=");
  });

  it("lists markers and reads a marked scene", async () => {
    const { count, markers } = await client.findMarkers("", 1, 3);
    expect(count).toBeGreaterThan(0);
    const id = markers[0]!.scene.id;
    const detail = await client.sceneDetail(id);
    expect(detail.scene_markers.length).toBeGreaterThan(0);
    const playback = await client.playback(id);
    expect(playback.markers).toHaveLength(detail.scene_markers.length);
  });

  it("combines a performer facet with a performer source", async () => {
    const { entities } = await client.findEntities("performers", "", 1, 2);
    const [a, b] = entities;
    const own = { performers: { value: [a!.id], modifier: "INCLUDES" } };
    const both = await client.findSceneRefs({
      perPage: 1,
      sceneFilter: withFacets(own, { performer: b, tag: undefined }),
    });
    const alone = await client.findSceneRefs({ perPage: 1, sceneFilter: own });
    expect(both.count).toBeLessThanOrEqual(alone.count);
  });
});
