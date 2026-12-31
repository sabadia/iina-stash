import type { StreamRef } from "./urls";

export interface PlayItem extends StreamRef {
  title: string;
  duration?: number | undefined;
}

export interface PlayRequest {
  items: PlayItem[];
  startIndex: number;
}

export interface UiConfig {
  url: string;
  apiKey: string;
  connected: boolean;
  queueLimit: number;
  /** Length of a marker clip when the marker has no end. */
  markerSeconds: number;
}

export interface EditRequest {
  action: "rate" | "o" | "organized" | "seek";
  /** Stars for `rate`, 1 or -1 for `o`, seconds for `seek`. */
  value: number;
}

export interface ConnectRequest {
  url: string;
  /** Empty keeps the stored key. */
  apiKey: string;
}

export interface ConnectResult {
  ok: boolean;
  message: string;
}
