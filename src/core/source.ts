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

export interface Facets {
  /** Stars, 1 to 5. */
  minRating?: number;
  resolution?: "STANDARD_HD" | "FULL_HD" | "FOUR_K";
  played?: "yes" | "no";
}

// Stash only offers "greater than", so "at least" is greater than the step below.
const BELOW = { STANDARD_HD: "WEB_HD", FULL_HD: "STANDARD_HD", FOUR_K: "QUAD_HD" } as const;

export function withFacets(filter: Record<string, unknown> = {}, facets: Facets) {
  const out = { ...filter };
  if (facets.minRating) {
    out.rating100 = { modifier: "GREATER_THAN", value: facets.minRating * 20 - 1 };
  }
  if (facets.resolution) {
    out.resolution = { modifier: "GREATER_THAN", value: BELOW[facets.resolution] };
  }
  if (facets.played) {
    out.play_count = { modifier: facets.played === "yes" ? "GREATER_THAN" : "EQUALS", value: 0 };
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
