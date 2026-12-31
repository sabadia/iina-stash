import { describe, expect, it } from "vitest";
import { ActivityTracker } from "../src/core/activity";
import { SceneSession } from "../src/core/scene-session";
import type { Playback, StashClient } from "../src/core/stash";

function tracker(duration = 100, minimumPlayPercent = 0) {
  const sent: unknown[][] = [];
  const server = { up: true };
  const record = (...entry: unknown[]) => (sent.push(entry), Promise.resolve(server.up));
  const activity = new ActivityTracker({
    addPlay: (id) => record("play", id),
    saveActivity: (...args) => record("save", ...args),
  });
  activity.start({ id: "1", duration, minimumPlayPercent });
  const watch = (from: number, seconds: number) => {
    for (let i = 1; i <= seconds; i++) activity.tick(from + i, false);
  };
  return { activity, sent, watch, server };
}

describe("ActivityTracker", () => {
  it("saves every ten seconds and counts one play", () => {
    const { sent, watch } = tracker();
    watch(0, 25);
    expect(sent).toEqual([
      ["play", "1"],
      ["save", "1", 10, 10],
      ["save", "1", 20, 10],
    ]);
  });

  it("saves once on pause, not on every paused second", () => {
    const { activity, sent, watch } = tracker();
    watch(0, 3);
    activity.tick(3, true);
    activity.tick(3, true);
    expect(sent).toEqual([
      ["play", "1"],
      ["save", "1", 3, 3],
    ]);
  });

  it("saves a position sought to while paused", () => {
    const { activity, sent, watch } = tracker();
    watch(0, 3);
    activity.tick(3, true);
    activity.tick(60, true);
    activity.stop();
    expect(sent.at(-1)).toEqual(["save", "1", 60, 0]);
  });

  it("clears the resume point near the end", () => {
    const { activity, sent, watch } = tracker();
    watch(95, 3);
    activity.stop();
    expect(sent.at(-1)).toEqual(["save", "1", 0, 3]);
  });

  it("waits for the server's minimum before counting a play", () => {
    const { sent, watch } = tracker(100, 15);
    watch(0, 10);
    expect(sent.map((s) => s[0])).toEqual(["save"]);
    watch(10, 10);
    expect(sent.map((s) => s[0])).toEqual(["save", "play", "save"]);
  });

  it("sends refused play time and the play again", async () => {
    const { sent, watch, server } = tracker();
    server.up = false;
    watch(0, 10);
    await new Promise((r) => setTimeout(r, 0));
    server.up = true;
    watch(10, 10);
    expect(sent.slice(2)).toEqual([
      ["play", "1"],
      ["save", "1", 20, 20],
    ]);
  });

  it("records nothing for a scene that never played", () => {
    const { activity, sent } = tracker();
    activity.tick(50, true);
    activity.stop();
    expect(sent).toEqual([]);
  });
});

const playback: Playback = {
  streamUrl: "u",
  resumeTime: 0,
  duration: 100,
  rating100: 40,
  oCounter: 2,
  organized: false,
  trackActivity: true,
  minimumPlayPercent: 0,
  markers: [],
  captions: [],
};

function session(options: { sync?: boolean; fail?: boolean } = {}) {
  const calls: unknown[][] = [];
  const logs: string[] = [];
  const notices: string[] = [];
  const record =
    (name: string, result?: unknown) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      if (options.fail) throw new Error("Secret Scene Title");
      return result;
    };
  const client = {
    addPlay: record("addPlay"),
    saveActivity: record("saveActivity"),
    setRating: record("setRating"),
    setOrganized: record("setOrganized"),
    changeOCounter: record("changeOCounter", 3),
  } as unknown as StashClient;
  const value = new SceneSession({
    client: () => client,
    syncEnabled: () => options.sync ?? true,
    notify: (message) => notices.push(message),
    log: (line) => logs.push(line),
    changed: () => undefined,
    setChapters: (list) => calls.push(["chapters", list.length]),
    addCaptions: () => calls.push(["captions"]),
  });
  const run = (ref: { start?: number; end?: number } = {}) => {
    value.prepare({ id: "7", ...ref }, playback);
    value.loaded();
    value.tick(1, false);
    value.unload();
  };
  return { value, calls, logs, notices, run };
}

describe("SceneSession", () => {
  it("syncs a full scene", () => {
    const { calls, run } = session();
    run();
    expect(calls.map((c) => c[0])).toEqual(["addPlay", "saveActivity"]);
  });

  it.each([
    ["a marker clip", {}, { start: 30, end: 40 }],
    ["sync turned off", { sync: false }, {}],
  ])("saves nothing for %s", (_, options, ref) => {
    const { calls, run } = session(options);
    run(ref);
    expect(calls).toEqual([]);
  });

  it("syncs a scene opened at a marker", () => {
    const { calls, run } = session();
    run({ start: 30 });
    expect(calls.map((c) => c[0])).toContain("saveActivity");
  });

  it.each([
    ["another file loads", (value: SceneSession) => value.discard()],
    ["the player unloads", (value: SceneSession) => value.unload()],
  ])("forgets a scene that never opened when %s", (_, drop) => {
    const { value, calls } = session();
    value.prepare({ id: "7" }, playback);
    drop(value);
    value.loaded();
    value.tick(1, false);
    value.unload();
    expect(value.scene).toBeNull();
    expect(calls).toEqual([]);
  });

  it("carries on, without a second play, when the same scene is opened again", () => {
    const { value, calls } = session();
    value.prepare({ id: "7" }, playback);
    value.loaded();
    value.tick(1, false);
    value.hold();
    value.unload();
    value.discard();
    value.prepare({ id: "7" }, playback);
    value.loaded();
    value.tick(2, false);
    value.unload();
    expect(calls.filter((c) => c[0] === "addPlay")).toHaveLength(1);
  });

  it("closes the scene when it cannot be opened again", () => {
    const { value } = session();
    value.prepare({ id: "7" }, playback);
    value.loaded();
    value.hold();
    value.release();
    expect(value.scene).toBeNull();
  });

  it("edits the scene that is playing", async () => {
    const { value, calls, notices } = session();
    value.prepare({ id: "7" }, playback);
    value.loaded();
    await value.setRating(5);
    await value.changeOCounter(1);
    await value.toggleOrganized();
    expect(calls).toEqual([
      ["setRating", "7", 100],
      ["changeOCounter", "7", 1],
      ["setOrganized", "7", true],
    ]);
    expect(value.scene).toMatchObject({ rating100: 100, oCounter: 3, organized: true });
    expect(notices).toContain("O-counter: 3");
  });

  it("changes nothing when no Stash scene is playing", async () => {
    const { value, calls, notices } = session();
    await value.setRating(5);
    expect(calls).toEqual([]);
    expect(notices).toEqual(["Stash: no Stash scene is playing"]);
  });

  it("logs ids and codes only when a write fails", async () => {
    const { value, logs, run } = session({ fail: true });
    value.prepare({ id: "7" }, playback);
    value.loaded();
    await value.setRating(1);
    run();
    await new Promise((r) => setTimeout(r, 0));
    expect(logs.join()).toContain("scene=7 code=unexpected");
    expect(logs.join()).not.toContain("Secret");
  });
});
