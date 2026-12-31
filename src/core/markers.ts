import type { PlayItem } from "./protocol";
import { formatDuration, sceneTitle } from "./scene";

export interface Marker {
  id: string;
  title: string;
  seconds: number;
  end_seconds: number | null;
  primary_tag: { name: string };
}

export interface SceneMarker extends Marker {
  screenshot: string | null;
  scene: { id: string; title: string | null; files: { basename: string }[] };
}

export const markerName = (marker: Marker): string =>
  marker.title.trim() || marker.primary_tag.name;

export interface Chapter {
  title: string;
  time: number;
}

/** Markers as player chapters, with a first chapter so the opening is not nameless. */
export function chapters(markers: Marker[]): Chapter[] {
  const list = [...markers]
    .sort((a, b) => a.seconds - b.seconds)
    .map((marker) => ({ title: markerName(marker), time: marker.seconds }));
  if (list.length && list[0]!.time > 0) list.unshift({ title: "Start", time: 0 });
  return list;
}

/** One marker as a playlist entry. A marker without an end gets `clipSeconds`, 0 meaning none. */
export function markerItem(
  marker: Marker,
  scene: SceneMarker["scene"],
  clipSeconds: number,
): PlayItem {
  const start = marker.seconds;
  const own = marker.end_seconds && marker.end_seconds > start ? marker.end_seconds : undefined;
  const end = own ?? (clipSeconds > 0 ? start + clipSeconds : undefined);
  return {
    id: scene.id,
    title: `${markerName(marker)} · ${sceneTitle(scene)} (${formatDuration(start)})`,
    start,
    end,
    duration: end === undefined ? undefined : end - start,
  };
}
