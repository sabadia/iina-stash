import { describe, expect, it } from "vitest";
import { decodePayload, encodePayload } from "../src/core/bridge";
import { buildM3u } from "../src/core/m3u";
import { formatDuration, sceneTitle } from "../src/core/scene";
import { normalizeBaseUrl, parseStreamUrl, rebase, streamUrl } from "../src/core/urls";

const BASE = "https://stash.example";

describe("bridge payloads", () => {
  it("survive IINA's unescaped template literal", () => {
    const data = { title: "a`b${globalThis.pwned = 1}c\\d\"e'f\n日本" };
    const wire = encodePayload(data);
    expect(wire).not.toMatch(/[`$\\"{}\n]/);
    // Exactly how IINA builds the script it evaluates.
    const received = new Function(`return String.raw\`"${wire}"\``)() as string;
    expect(decodePayload(JSON.parse(received) as string)).toEqual(data);
  });
});

describe("normalizeBaseUrl", () => {
  it.each([
    ["stash.example", "https://stash.example"],
    ["HTTP://Stash.Example:9999/", "http://stash.example:9999"],
    ["https://stash.example:443/graphql", "https://stash.example"],
    [" https://host/stash/ ", "https://host/stash"],
    ["https://stash.example/?x=1#y", "https://stash.example"],
  ])("%s", (input, expected) => expect(normalizeBaseUrl(input)).toBe(expected));

  it.each(["", "ftp://host", "https://user:pass@host", "https://"])("rejects %j", (input) => {
    expect(() => normalizeBaseUrl(input)).toThrow(/http\(s\):\/\/host/);
  });
});

describe("stream URLs", () => {
  it("round-trip, with and without a clip range", () => {
    for (const ref of [{ id: "7" }, { id: "7", start: 12.5 }, { id: "7", start: 1, end: 30 }]) {
      expect(parseStreamUrl(BASE, streamUrl(BASE, ref))).toEqual(ref);
    }
  });

  it.each([
    "https://stash.example.evil.test/scene/7/stream",
    "https://evil.test/scene/7/stream",
    "https://evil.test/?u=https://stash.example/scene/7/stream",
    "http://stash.example/scene/7/stream",
    "https://stash.example/scene/7/stream?apikey=x",
    "https://stash.example/scene/7/screenshot",
  ])("ignores %s", (url) => expect(parseStreamUrl(BASE, url)).toBeNull());

  // Same length as the configured address, so only comparing it can tell them apart.
  it("matches no other host", () => {
    expect(
      parseStreamUrl("https://stash.example", "https://stash.examplf/scene/1/stream"),
    ).toBeNull();
  });

  it("matches nothing before the plugin is connected", () => {
    expect(parseStreamUrl("", "/scene/7/stream")).toBeNull();
  });

  it("moves server URLs onto the configured address", () => {
    expect(rebase(BASE, "http://10.0.0.5:9999/scene/1/stream?signature=a&x=%2F")).toBe(
      `${BASE}/scene/1/stream?signature=a&x=%2F`,
    );
  });
});

describe("buildM3u", () => {
  it("cannot be given extra entries through a title", () => {
    const text = buildM3u([
      { title: "one\nhttps://evil.test/x\r\n#EXTINF:1,two", url: "u1", duration: 61.6 },
      { title: "comma, kept", url: "u2" },
    ]);
    expect(text.split("\n")).toEqual([
      "#EXTM3U",
      "#EXTINF:62,one https://evil.test/x #EXTINF:1,two",
      "u1",
      "#EXTINF:-1,comma, kept",
      "u2",
      "",
    ]);
  });
});

describe("scene text", () => {
  it("falls back from title to file name to id", () => {
    const files = [{ basename: "My.Clip.mp4" }];
    expect(sceneTitle({ id: "3", title: " T ", files })).toBe("T");
    expect(sceneTitle({ id: "3", title: "", files })).toBe("My.Clip");
    expect(sceneTitle({ id: "3", title: null, files: [] })).toBe("Scene 3");
  });

  it("formats durations", () => {
    expect([59, 61, 3723].map(formatDuration)).toEqual(["0:59", "1:01", "1:02:03"]);
  });
});
