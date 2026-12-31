/**
 * Saved filters are stored in the web UI's own shape, not the query's. This converts the criteria
 * it knows and names the rest, because silently dropping one would play the wrong scenes.
 */
export interface SavedFilter {
  id: string;
  name: string;
  find_filter: {
    q?: string | null;
    sort?: string | null;
    direction?: "ASC" | "DESC" | null;
  } | null;
  object_filter: Record<string, unknown> | null;
}

export type Converted =
  { ok: true; sceneFilter: Record<string, unknown> } | { ok: false; unsupported: string[] };

interface Saved {
  modifier?: string;
  value?: unknown;
}

const words = (list: string) => new Set(list.split(" "));
const HIERARCHICAL = words("tags performer_tags studios groups");
const ID_LISTS = words("performers galleries movies");
const RANGES = words(
  "rating100 o_counter framerate bitrate duration resume_time play_duration play_count tag_count " +
    "performer_count performer_age stash_id_count interactive_speed file_count date " +
    "production_date created_at updated_at last_played_at",
);
const TEXT = words(
  "title code path details director oshash checksum video_codec audio_codec url captions",
);
const BOOLEANS = words("organized interactive performer_favorite");
const PLAIN_STRINGS = words("has_markers is_missing");

const RESOLUTIONS: Record<string, string> = {
  "144p": "VERY_LOW",
  "240p": "LOW",
  "360p": "R360P",
  "480p": "STANDARD",
  "540p": "WEB_HD",
  "720p": "STANDARD_HD",
  "1080p": "FULL_HD",
  "1440p": "QUAD_HD",
  "4k": "FOUR_K",
  "5k": "FIVE_K",
  "6k": "SIX_K",
  "7k": "SEVEN_K",
  "8k": "EIGHT_K",
  huge: "HUGE",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ids = (list: unknown): string[] =>
  Array.isArray(list) ? list.map((item) => String(isObject(item) ? item.id : item)) : [];

/** Returns undefined for anything that cannot be expressed exactly. */
function convertOne(key: string, saved: Saved): unknown {
  const { modifier, value } = saved;
  if (HIERARCHICAL.has(key) || ID_LISTS.has(key)) {
    const grouped = isObject(value) ? value : { items: value };
    const out: Record<string, unknown> = { value: ids(grouped.items), modifier };
    if (isObject(value)) out.excludes = ids(value.excluded);
    if (HIERARCHICAL.has(key)) {
      out.depth = modifier === "EQUALS" ? 0 : Number(grouped.depth ?? 0);
    }
    return out;
  }
  if (RANGES.has(key)) {
    const range = isObject(value) ? value : { value };
    return { modifier, value: range.value ?? 0, value2: range.value2 };
  }
  if (TEXT.has(key)) return { modifier, value: value ?? "" };
  if (BOOLEANS.has(key)) return value === "true" || value === true;
  if (PLAIN_STRINGS.has(key)) return typeof value === "string" ? value : undefined;
  if (key === "resolution") {
    const resolution = RESOLUTIONS[String(value).toLowerCase()];
    return resolution && { modifier, value: resolution };
  }
  if (key === "orientation" && Array.isArray(value)) {
    return { value: value.map((item) => String(item).toUpperCase()) };
  }
  return undefined;
}

export function convertSavedFilter(objectFilter: Record<string, unknown> | null): Converted {
  const sceneFilter: Record<string, unknown> = {};
  const unsupported: string[] = [];
  for (const [key, saved] of Object.entries(objectFilter ?? {})) {
    const converted = isObject(saved) ? convertOne(key, saved as Saved) : undefined;
    if (converted === undefined) unsupported.push(key);
    else sceneFilter[key] = converted;
  }
  return unsupported.length ? { ok: false, unsupported } : { ok: true, sceneFilter };
}
