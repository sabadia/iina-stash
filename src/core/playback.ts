import { describeError, errorCode } from "./errors";
import { buildM3u } from "./m3u";
import type { PlayItem } from "./protocol";
import type { Playback } from "./stash";
import { expiryOf, parseStreamUrl, streamUrl, type StreamRef } from "./urls";

/** A signed address is replaced this long before it expires. */
const REFRESH_MARGIN = 10;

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
  /** Unpauses and restores a minimised window. */
  reveal(): void;
}

export interface PlaybackDeps {
  player: PlayerPort;
  /** Empty when the plugin is not connected yet. */
  baseUrl(): string;
  resolve(id: string): Promise<Playback>;
  resumeEnabled(): boolean;
  log(line: string): void;
  prepared(ref: StreamRef, playback: Playback): void;
  /** A file is about to load, of any kind. */
  loading(): void;
  /** A Stash file could not be opened. */
  failed(): void;
  /** Unix seconds. */
  now(): number;
}

export class PlaybackController {
  private pendingIndex: number | null = null;
  private refreshAt: number | undefined;
  private repause = false;
  private reopening: { index: number; position: number; paused: boolean } | undefined;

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
    // The entry is always chosen, the first included: left alone, mpv starts a playlist at
    // whichever file it has a saved position for.
    if (this.deps.player.isIdle()) {
      // The playlist does not exist until mpv has read the file, so jump from the load hook.
      this.pendingIndex = index;
      this.deps.player.open(path);
    } else {
      // IINA's own open closes a busy window first; loadlist replaces the playlist in place.
      this.pendingIndex = null;
      this.deps.player.command("loadlist", [path, "replace"]);
      this.deps.player.command("playlist-play-index", [String(index)]);
      this.deps.player.reveal();
    }
  }

  /** True once after a paused file was opened again: IINA resumes whatever it loads. */
  takeRepause(): boolean {
    const repause = this.repause;
    this.repause = false;
    return repause;
  }

  /** Whether the playing file's address is about to stop working. */
  expiring(): boolean {
    return this.refreshAt !== undefined && this.deps.now() >= this.refreshAt;
  }

  /**
   * Opens the current entry again with a new address, where it was. Seeking an expired address
   * fails, and mpv takes that for the end of the file and moves on.
   */
  reopen(position: number, paused: boolean): void {
    const index = this.deps.player.getNumber("playlist-pos");
    this.refreshAt = undefined;
    this.reopening = { index, position, paused };
    this.deps.player.command("playlist-play-index", [String(index)]);
  }

  /** mpv's on_load hook: swaps the stored address for a signed one. */
  async onLoad(): Promise<void> {
    const { player } = this.deps;
    this.deps.loading();
    this.refreshAt = undefined;
    const ref = parseStreamUrl(this.deps.baseUrl(), player.getString("stream-open-filename"));
    if (!ref) return;

    const pending = this.pendingIndex;
    this.pendingIndex = null;
    if (pending !== null && player.getNumber("playlist-pos") !== pending) {
      player.command("playlist-play-index", [String(pending)]);
      return;
    }

    const reopening =
      this.reopening?.index === player.getNumber("playlist-pos") ? this.reopening : undefined;
    this.reopening = undefined;

    // Neither a signed URL nor a server address is any business of yt-dlp, failures included.
    player.set("file-local-options/ytdl", false);
    try {
      const playback = await this.deps.resolve(ref.id);
      player.set("stream-open-filename", playback.streamUrl);
      // IINA restores its own saved position before this hook runs, so the start is always
      // given, zero included, for Stash's position to win.
      const resume = this.deps.resumeEnabled() ? playback.resumeTime : undefined;
      const start = reopening?.position ?? ref.start ?? resume;
      this.repause = !!reopening?.paused;
      if (start !== undefined) player.set("file-local-options/start", String(start));
      if (ref.end !== undefined) player.set("file-local-options/end", String(ref.end));
      this.deps.prepared(ref, playback);
      // A clock far from the server's would make a fresh address look expired: leave it then.
      const expires = expiryOf(playback.streamUrl);
      if (expires !== undefined && expires - this.deps.now() > REFRESH_MARGIN) {
        this.refreshAt = expires - REFRESH_MARGIN;
      }
    } catch (error) {
      this.deps.log(`load failed scene=${ref.id} code=${errorCode(error)}`);
      this.deps.failed();
      player.notify(`Stash: ${describeError(error)}`);
      // Every other entry would fail the same way, one request each.
      const code = errorCode(error);
      if (code === "unreachable" || code === "unauthorized") {
        player.command("stop", ["keep-playlist"]);
      }
    }
  }
}
