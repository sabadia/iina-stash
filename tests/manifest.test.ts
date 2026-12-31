import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const info = JSON.parse(readFileSync("Info.json", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

describe("Info.json", () => {
  it("has the keys IINA requires", () => {
    for (const key of ["name", "version", "identifier", "author", "entry"]) {
      expect(info).toHaveProperty(key);
    }
  });

  it("matches the package version", () => {
    expect(info.version).toBe(pkg.version);
  });
});
