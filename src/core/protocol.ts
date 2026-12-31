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
