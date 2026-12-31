import { describe, expect, it } from "vitest";
import { StashClient, type Transport } from "../src/core/stash";

const connection = { url: "https://stash.example", apiKey: "k" };
const answer =
  (body: unknown, status = 200): Transport =>
  async () => ({ status, body });
const client = (transport: Transport) => new StashClient(connection, transport);

const sceneWith = (stream: string) =>
  answer({
    data: {
      findScene: {
        resume_time: 9,
        rating100: 60,
        o_counter: null,
        organized: true,
        files: [{ duration: 100 }],
        paths: { stream, caption: null },
        scene_markers: [],
        captions: null,
      },
      configuration: { ui: {} },
    },
  });

describe("StashClient", () => {
  it.each([
    [answer(null, 401), "unauthorized"],
    [answer(null, 502), "http"],
    [answer({ errors: [{ message: "bad field" }] }, 422), "graphql"],
    [(async () => Promise.reject(new Error("dns"))) as Transport, "unreachable"],
  ])("maps failures to stable codes", async (transport, code) => {
    await expect(client(transport).version()).rejects.toMatchObject({ code });
  });

  it("returns the signed URL on the configured address", async () => {
    const signed = "http://internal:9999/scene/1/stream?cid=a&expires=1&signature=s";
    await expect(client(sceneWith(signed)).playback("1")).resolves.toEqual({
      streamUrl: "https://stash.example/scene/1/stream?cid=a&expires=1&signature=s",
      resumeTime: 9,
      duration: 100,
      rating100: 60,
      oCounter: 0,
      organized: true,
      trackActivity: true,
      minimumPlayPercent: 0,
      markers: [],
      captions: [],
    });
  });

  // Stash before 0.32 puts the key in the URL, which mpv would write to its log.
  it.each([
    "https://stash.example/scene/1/stream?apikey=SECRET",
    "https://stash.example/scene/1/stream",
    "https://stash.example/scene/1/stream?apikey=SECRET&signature=s",
  ])("refuses a URL that is not safely signed: %s", async (stream) => {
    await expect(client(sceneWith(stream)).playback("1")).rejects.toMatchObject({
      code: "unsigned",
    });
  });

  it("accepts an unsigned URL from a server with no key", async () => {
    const open = new StashClient(
      { url: "https://stash.example", apiKey: "" },
      sceneWith("https://stash.example/scene/1/stream"),
    );
    await expect(open.playback("1")).resolves.toMatchObject({
      streamUrl: "https://stash.example/scene/1/stream",
    });
  });

  it("reports a missing scene", async () => {
    await expect(client(answer({ data: { findScene: null } })).playback("1")).rejects.toMatchObject(
      { code: "not_found" },
    );
  });
});
