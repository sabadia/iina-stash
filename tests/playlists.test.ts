import { describe, expect, it } from "vitest";
import { convertSavedFilter } from "../src/core/saved-filter";
import { collectQueue, entitySource, shuffled, withFacets } from "../src/core/source";
import { StashClient } from "../src/core/stash";

const label = (id: string) => ({ id, label: "x" });

describe("convertSavedFilter", () => {
  it("converts each kind of criterion to the query's shape", () => {
    expect(
      convertSavedFilter({
        tags: {
          modifier: "INCLUDES_ALL",
          value: { items: [label("1")], excluded: [label("2")], depth: -1 },
        },
        performers: { modifier: "INCLUDES", value: { items: [label("3")], excluded: [] } },
        play_count: { modifier: "GREATER_THAN", value: { value: 0 } },
        resolution: { modifier: "EQUALS", value: "1080p" },
        organized: { modifier: "EQUALS", value: "false" },
        has_markers: { modifier: "EQUALS", value: "true" },
        title: { modifier: "INCLUDES", value: "abc" },
        orientation: { modifier: "EQUALS", value: ["Portrait"] },
      }),
    ).toEqual({
      ok: true,
      sceneFilter: {
        tags: { modifier: "INCLUDES_ALL", value: ["1"], excludes: ["2"], depth: -1 },
        performers: { modifier: "INCLUDES", value: ["3"], excludes: [] },
        play_count: { modifier: "GREATER_THAN", value: 0, value2: undefined },
        resolution: { modifier: "EQUALS", value: "FULL_HD" },
        organized: false,
        has_markers: "true",
        title: { modifier: "INCLUDES", value: "abc" },
        orientation: { value: ["PORTRAIT"] },
      },
    });
  });

  it("names what it cannot convert instead of dropping it", () => {
    expect(
      convertSavedFilter({
        organized: { modifier: "EQUALS", value: "true" },
        duplicated: { modifier: "EQUALS", value: {} },
        resolution: { modifier: "EQUALS", value: "9000p" },
      }),
    ).toEqual({ ok: false, unsupported: ["duplicated", "resolution"] });
  });
});

describe("sources", () => {
  it("keeps group order and includes sub-tags", () => {
    expect(entitySource("groups", { id: "4", name: "G" })).toMatchObject({
      sort: "group_scene_number",
      direction: "ASC",
    });
    expect(entitySource("tags", { id: "4", name: "T" }).sceneFilter).toEqual({
      tags: { value: ["4"], modifier: "INCLUDES", depth: -1 },
    });
  });

  it("adds facets without changing the original filter", () => {
    const original = { organized: true };
    expect(withFacets(original, { minRating: 4, resolution: "FULL_HD", played: "no" })).toEqual({
      organized: true,
      rating100: { modifier: "GREATER_THAN", value: 79 },
      resolution: { modifier: "GREATER_THAN", value: "STANDARD_HD" },
      play_count: { modifier: "EQUALS", value: 0 },
    });
    expect(original).toEqual({ organized: true });
  });

  it("adds performer, studio and tag without loosening the source's own filter", () => {
    const own = { performers: { value: ["1"], modifier: "INCLUDES" } };
    const picked = { id: "2", name: "n" };
    expect(withFacets(own, { performer: picked, studio: picked, tag: picked })).toEqual({
      ...own,
      AND: { performers: { value: ["2"], modifier: "INCLUDES" } },
      studios: { value: ["2"], modifier: "INCLUDES", depth: -1 },
      tags: { value: ["2"], modifier: "INCLUDES", depth: -1 },
    });
  });

  it("shuffles with a seeded random sort", () => {
    expect(shuffled({ sort: "date" }, () => 0.5).sort).toBe("random_50000000");
  });

  it("asks for the whole list up to the limit and reports the total", async () => {
    let sent: Record<string, unknown> = {};
    const client = new StashClient({ url: "u", apiKey: "k" }, async (_url, _key, body) => {
      sent = body.variables.filter as Record<string, unknown>;
      const scenes = [{ id: "1", title: null, files: [{ basename: "a.mp4", duration: 5 }] }];
      return { status: 200, body: { data: { findScenes: { count: 9, scenes } } } };
    });
    await expect(collectQueue(client, { page: 3 }, 2)).resolves.toEqual({
      total: 9,
      items: [{ id: "1", title: "a", duration: 5 }],
    });
    expect(sent).toMatchObject({ page: 1, per_page: 2 });
  });
});
