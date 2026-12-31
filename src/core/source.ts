import type { PlayItem } from "./protocol";
import { sceneTitle } from "./scene";
import type { SceneQuery, StashClient } from "./stash";

/** An ordered set of scenes the browser can show and play. */
export interface Source {
  label: string;
  sceneFilter?: Record<string, unknown>;
  q?: string;
  sort?: string;
  direction?: "ASC" | "DESC";
}

export type EntityKind = "performers" | "studios" | "tags" | "groups";

export function entitySource(kind: EntityKind, entity: { id: string; name: string }): Source {
  const value = [entity.id];
  switch (kind) {
    case "performers":
      return { label: entity.name, sceneFilter: { performers: { value, modifier: "INCLUDES" } } };
    case "groups":
      return {
        label: entity.name,
        sceneFilter: { groups: { value, modifier: "INCLUDES", depth: -1 } },
        sort: "group_scene_number",
        direction: "ASC",
      };
    default:
      return {
        label: entity.name,
        sceneFilter: { [kind]: { value, modifier: "INCLUDES", depth: -1 } },
      };
  }
}

export interface Picked {
  id: string;
  name: string;
}

export interface Facets {
  performer?: Picked | undefined;
  studio?: Picked | undefined;
  tag?: Picked | undefined;
  /** Stars, 1 to 5. */
  minRating?: number | undefined;
  resolution?: "STANDARD_HD" | "FULL_HD" | "FOUR_K" | undefined;
  played?: "yes" | "no" | undefined;
}

// Stash only offers "greater than", so "at least" is greater than the step below.
const BELOW = { STANDARD_HD: "WEB_HD", FULL_HD: "STANDARD_HD", FOUR_K: "QUAD_HD" } as const;

type Filter = Record<string, unknown>;

/** Adds a condition. One the filter already has on the same field is kept, and both must hold. */
function narrow(filter: Filter, key: string, value: unknown): Filter {
  if (!(key in filter)) return { ...filter, [key]: value };
  return { ...filter, AND: narrow((filter.AND as Filter | undefined) ?? {}, key, value) };
}

export function withFacets(filter: Filter = {}, facets: Facets) {
  let out = { ...filter };
  const includes = (picked: Picked, depth?: number) => ({
    value: [picked.id],
    modifier: "INCLUDES",
    ...(depth === undefined ? {} : { depth }),
  });
  if (facets.performer) out = narrow(out, "performers", includes(facets.performer));
  if (facets.studio) out = narrow(out, "studios", includes(facets.studio, -1));
  if (facets.tag) out = narrow(out, "tags", includes(facets.tag, -1));
  if (facets.minRating) {
    out = narrow(out, "rating100", { modifier: "GREATER_THAN", value: facets.minRating * 20 - 1 });
  }
  if (facets.resolution) {
    out = narrow(out, "resolution", { modifier: "GREATER_THAN", value: BELOW[facets.resolution] });
  }
  if (facets.played) {
    out = narrow(out, "play_count", {
      modifier: facets.played === "yes" ? "GREATER_THAN" : "EQUALS",
      value: 0,
    });
  }
  return out;
}

export const shuffled = (query: SceneQuery, random = Math.random): SceneQuery => ({
  ...query,
  sort: `random_${Math.floor(random() * 1e8)}`,
});

/** Every item of a query, up to `limit`. */
export async function collectQueue(
  client: StashClient,
  query: SceneQuery,
  limit: number,
): Promise<{ items: PlayItem[]; total: number }> {
  const { count, scenes } = await client.findSceneRefs({ ...query, page: 1, perPage: limit });
  return {
    total: count,
    items: scenes.map((scene) => ({
      id: scene.id,
      title: sceneTitle(scene),
      duration: scene.files[0]?.duration,
    })),
  };
}
