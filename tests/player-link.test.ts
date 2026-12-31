import { describe, expect, it } from "vitest";
import { PlayerLink, type LinkTimers } from "../src/core/player-link";

/** Timers run only when told to, so "inside the sender's call" is observable. */
function setup() {
  let queue: { callback: () => void; ms: number; id: number }[] = [];
  let next = 0;
  let inIncomingCall = false;
  const posts: { name: string; reentrant: boolean }[] = [];
  let created = 0;
  const timers: LinkTimers = {
    set: (callback, ms) => (queue.push({ callback, ms, id: ++next }), next),
    clear: (id) => (queue = queue.filter((t) => t.id !== id)),
  };
  const link = new PlayerLink(
    {
      create: () => ++created,
      post: (_player, name) => posts.push({ name, reentrant: inIncomingCall }),
    },
    timers,
  );
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  /** A message from the player: microtasks queued by it run before the sender resumes. */
  const receive = async () => {
    inIncomingCall = true;
    link.heard();
    await settle();
    inIncomingCall = false;
  };
  const run = async (maxMs: number) => {
    const due = queue.filter((t) => t.ms <= maxMs);
    queue = queue.filter((t) => t.ms > maxMs);
    due.forEach((t) => t.callback());
    await settle();
  };
  return { link, posts, receive, run, created: () => created };
}

describe("PlayerLink", () => {
  it("never posts from inside an incoming message", async () => {
    const { link, posts, receive, run } = setup();
    const sent = link.send("play", {});
    await receive();
    expect(posts).toEqual([]);
    await run(0);
    await expect(sent).resolves.toBe(true);
    expect(posts).toEqual([{ name: "play", reentrant: false }]);
  });

  it("reuses a player that answers, without creating another", async () => {
    const { link, posts, receive, run, created } = setup();
    void link.send("play", {});
    await receive();
    await run(0);
    void link.send("play", {});
    await receive();
    await run(0);
    expect(created()).toBe(1);
    expect(posts.map((p) => p.name)).toEqual(["play", "ping", "play"]);
    expect(posts.every((p) => !p.reentrant)).toBe(true);
  });

  it("creates a new player when the old one is silent, and gives up if that one is too", async () => {
    const { link, receive, run, created } = setup();
    void link.send("play", {});
    await receive();
    await run(0);
    const second = link.send("play", {});
    await run(800);
    await run(0);
    expect(created()).toBe(2);
    await run(10_000);
    await run(0);
    await expect(second).resolves.toBe(false);
  });
});
