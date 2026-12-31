import { describe, expect, it } from "vitest";
import { StashError } from "../src/core/errors";
import { PlaybackController, type PlayerPort } from "../src/core/playback";
import type { Playback } from "../src/core/stash";

const BASE = "https://stash.example";

function setup(
  options: { idle?: boolean; resume?: boolean; resumeTime?: number; fail?: Error } = {},
) {
  const calls: unknown[][] = [];
  const logs: string[] = [];
  const state = { url: "", position: 0 };
  const player: PlayerPort = {
    isIdle: () => options.idle ?? true,
    writeQueue: (content) => (calls.push(["write", content]), "/tmp/q.m3u8"),
    open: (path) => calls.push(["open", path]),
    getString: () => state.url,
    getNumber: () => state.position,
    set: (name, value) => calls.push(["set", name, value]),
    command: (name, args) => calls.push(["command", name, ...args]),
    notify: (message) => calls.push(["notify", message]),
  };
  const prepared: unknown[] = [];
  const playback: Playback = {
    rating100: null,
    oCounter: 0,
    organized: false,
    trackActivity: true,
    minimumPlayPercent: 0,
    markers: [],
    captions: [],
    streamUrl: `${BASE}/scene/1/stream?signature=SIG`,
    resumeTime: options.resumeTime ?? 42,
    duration: 100,
  };
  const controller = new PlaybackController({
    player,
    baseUrl: () => BASE,
    resolve: async () => {
      if (options.fail) throw options.fail;
      return playback;
    },
    resumeEnabled: () => options.resume ?? true,
    log: (line) => logs.push(line),
    prepared: (ref) => prepared.push(ref),
  });
  const load = async (url: string, position = 0) => {
    state.url = url;
    state.position = position;
    calls.length = 0;
    await controller.onLoad();
    return calls;
  };
  return { controller, calls, logs, load };
}

const items = [
  { id: "1", title: "A" },
  { id: "2", title: "B" },
  { id: "3", title: "C" },
];

describe("play", () => {
  it("opens a playlist of plain URLs on an idle player", () => {
    const { controller, calls } = setup();
    controller.play(items);
    expect(calls.map((c) => c[0])).toEqual(["write", "open"]);
    expect(calls[0]![1]).toContain(`${BASE}/scene/2/stream`);
    expect(calls[0]![1]).not.toMatch(/signature|apikey/);
  });

  it("replaces a busy player's playlist and jumps to the start item", () => {
    const { controller, calls } = setup({ idle: false });
    controller.play(items, 2);
    expect(calls.slice(1)).toEqual([
      ["command", "loadlist", "/tmp/q.m3u8", "replace"],
      ["command", "playlist-play-index", "2"],
    ]);
  });

  it("jumps from the load hook when the player was idle", async () => {
    const { controller, load } = setup();
    controller.play(items, 2);
    expect(await load(`${BASE}/scene/1/stream`, 0)).toEqual([
      ["command", "playlist-play-index", "2"],
    ]);
    expect((await load(`${BASE}/scene/3/stream`, 2))[0]).toEqual([
      "set",
      "stream-open-filename",
      `${BASE}/scene/1/stream?signature=SIG`,
    ]);
  });
});

describe("on_load", () => {
  it("swaps in the signed URL and resumes from Stash", async () => {
    const { load } = setup();
    expect(await load(`${BASE}/scene/1/stream`)).toEqual([
      ["set", "stream-open-filename", `${BASE}/scene/1/stream?signature=SIG`],
      ["set", "file-local-options/ytdl", false],
      ["set", "file-local-options/start", "42"],
    ]);
  });

  it("uses a clip's own range instead of the resume position", async () => {
    const { load } = setup();
    const calls = await load(`${BASE}/scene/1/stream#t=5,9`);
    expect(calls).toContainEqual(["set", "file-local-options/start", "5"]);
    expect(calls).toContainEqual(["set", "file-local-options/end", "9"]);
  });

  it("gives a zero start so IINA's own saved position cannot win", async () => {
    const { load } = setup({ resumeTime: 0 });
    expect(await load(`${BASE}/scene/1/stream`)).toContainEqual([
      "set",
      "file-local-options/start",
      "0",
    ]);
  });

  it("leaves the start to IINA when Stash resume is off", async () => {
    const { load } = setup({ resume: false });
    const calls = await load(`${BASE}/scene/1/stream`);
    expect(calls.map((c) => c[1])).not.toContain("file-local-options/start");
  });

  it("does nothing for other media", async () => {
    const { load } = setup();
    expect(await load("https://evil.test/scene/1/stream")).toEqual([]);
  });

  it("tells the user about a failure without logging server text", async () => {
    const { load, logs } = setup({ fail: new StashError("graphql", "Secret Scene Title") });
    const calls = await load(`${BASE}/scene/1/stream`);
    expect(calls).toEqual([["notify", "Stash: Stash rejected the request: Secret Scene Title"]]);
    expect(logs).toEqual(["load failed scene=1 code=graphql"]);
  });
});
