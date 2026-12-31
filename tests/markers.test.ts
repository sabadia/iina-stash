import { describe, expect, it } from "vitest";
import { chapters, markerItem, type Marker } from "../src/core/markers";

const marker = (seconds: number, title = "", end: number | null = null): Marker => ({
  id: String(seconds),
  title,
  seconds,
  end_seconds: end,
  primary_tag: { name: "Tag" },
});
const scene = { id: "5", title: "Scene", files: [] };

describe("chapters", () => {
  it("sorts, names by tag and opens with a start chapter", () => {
    expect(chapters([marker(90, "B"), marker(30)])).toEqual([
      { title: "Start", time: 0 },
      { title: "Tag", time: 30 },
      { title: "B", time: 90 },
    ]);
  });

  it("adds nothing to a scene without markers or with one at zero", () => {
    expect(chapters([])).toEqual([]);
    expect(chapters([marker(0, "A")])).toHaveLength(1);
  });
});

describe("markerItem", () => {
  it.each([
    ["its own end", marker(10, "A", 25), 30, 25],
    ["the default length", marker(10, "A"), 30, 40],
    ["the default when the end is not after the start", marker(10, "A", 10), 30, 40],
    ["no end when the length is zero", marker(10, "A"), 0, undefined],
  ])("uses %s", (_, value, clip, end) => {
    expect(markerItem(value, scene, clip)).toMatchObject({ id: "5", start: 10, end });
  });
});
