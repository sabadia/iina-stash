import { describeError, errorCode } from "./errors";
import { buildM3u } from "./m3u";
import type { PlayItem } from "./protocol";
import type { Playback } from "./stash";
import { parseStreamUrl, streamUrl, type StreamRef } from "./urls";

/** The player as the controller needs it. */
export interface PlayerPort {
  isIdle(): boolean;
  writeQueue(content: string): string;
  open(path: string): void;
  getString(name: string): string;
  getNumber(name: string): number;
  set(name: string, value: string | boolean): void;
  command(name: string, args: string[]): void;
  notify(message: string): void;
}

export interface PlaybackDeps {
  player: PlayerPort;
  /** Empty when the plugin is not connected yet. */
  baseUrl(): string;
  resolve(id: string): Promise<Playback>;
  resumeEnabled(): boolean;
  log(line: string): void;
  prepared(ref: StreamRef, playback: Playback): void;
}

export class PlaybackController {
  private pendingIndex: number | null = null;

  constructor(private readonly deps: PlaybackDeps) {}

  play(items: PlayItem[], startIndex = 0): void {
    const base = this.deps.baseUrl();
    if (!base || items.length === 0) return;
    const index = Math.min(Math.max(0, startIndex), items.length - 1);
    const path = this.deps.player.writeQueue(
      buildM3u(
        items.map((item) => ({
          title: item.title,
          duration: item.duration,
          url: streamUrl(base, item),
        })),
      ),
    );
    if (this.deps.player.isIdle()) {
      // The playlist does not exist until mpv has read the file, so jump from the load hook.
      this.pendingIndex = index > 0 ? index : null;
      this.deps.player.open(path);
    } else {
      // IINA's own open closes a busy window first; loadlist replaces the playlist in place.
      this.pendingIndex = null;
      this.deps.player.command("loadlist", [path, "replace"]);
      if (index > 0) this.deps.player.command("playlist-play-index", [String(index)]);
    }
  }

  /** mpv's on_load hook: swaps the stored address for a signed one. */
  async onLoad(): Promise<void> {
    const { player } = this.deps;
    const ref = parseStreamUrl(this.deps.baseUrl(), player.getString("stream-open-filename"));
    if (!ref) return;

    const pending = this.pendingIndex;
    this.pendingIndex = null;
    if (pending !== null && player.getNumber("playlist-pos") !== pending) {
      player.command("playlist-play-index", [String(pending)]);
      return;
    }

    try {
      const playback = await this.deps.resolve(ref.id);
      player.set("stream-open-filename", playback.streamUrl);
      // A scene whose file is gone must not send its signed URL on to yt-dlp.
      player.set("file-local-options/ytdl", false);
      // IINA restores its own saved position before this hook runs, so the start is always
      // given, zero included, for Stash's position to win.
      const resume = this.deps.resumeEnabled() ? playback.resumeTime : undefined;
      const start = ref.start ?? resume;
      if (start !== undefined) player.set("file-local-options/start", String(start));
      if (ref.end !== undefined) player.set("file-local-options/end", String(ref.end));
      this.deps.prepared(ref, playback);
    } catch (error) {
      this.deps.log(`load failed scene=${ref.id} code=${errorCode(error)}`);
      player.notify(`Stash: ${describeError(error)}`);
    }
  }
}
