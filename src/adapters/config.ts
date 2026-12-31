import type { UiConfig } from "../core/protocol";
import { loadConnection } from "./credentials";

function wholeNumber(key: string, fallback: number, max: number, min = 1): number {
  const value = Math.floor(Number(iina.preferences.get(key) ?? fallback));
  return value >= min ? Math.min(value, max) : fallback;
}

/** What a web view needs to talk to Stash. */
export function uiConfig(): UiConfig {
  const connection = loadConnection();
  return {
    url: connection?.url ?? "",
    apiKey: connection?.apiKey ?? "",
    connected: connection !== null,
    queueLimit: wholeNumber("queue_limit", 1000, 5000),
    markerSeconds: wholeNumber("marker_seconds", 30, 3600, 0),
  };
}

/** Opens a scene in the default browser. Ids are numbers; anything else is ignored. */
export function openInStash(id: string): void {
  const url = loadConnection()?.url;
  if (url && /^\d+$/.test(id)) iina.utils.open(`${url}/scenes/${id}`);
}
