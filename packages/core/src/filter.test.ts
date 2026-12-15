import { describe, expect, it } from "vitest";
import { decodeFilter, encodeFilter, parseFilter, resolveTimeRef } from "./index.js";

describe("filter language", () => {
  const example = {
    and: [
      { type: ["character", "faction"] },
      { inside: "place:france" },
      { existsAt: "$t" },
      { importance: { gte: 3 } },
      { related: { kind: "member_of", to: "faction:catholic-league" } },
      { not: { status: ["retconned"] } },
      { or: [{ tags: { any: ["court"] } }, { text: "valois" }] },
    ],
  };

  it("accepts the documented example", () => {
    expect(parseFilter(example)).toEqual(example);
  });

  it("rejects unknown keys, bad importance and empty type lists", () => {
    expect(() => parseFilter({ colour: "red" })).toThrow();
    expect(() => parseFilter({ importance: { gte: 11 } })).toThrow();
    expect(() => parseFilter({ type: [] })).toThrow();
    expect(() => parseFilter({ tags: {} })).toThrow();
    expect(() => parseFilter({ type: ["city"], text: "x" })).toThrow();
  });

  it("round-trips through a URL-safe string", () => {
    expect(decodeFilter(encodeFilter(parseFilter(example)))).toEqual(example);
  });

  it("resolves $t to the time cursor", () => {
    expect(resolveTimeRef("$t", 42)).toBe(42);
    expect(resolveTimeRef(undefined, 42)).toBe(42);
    expect(resolveTimeRef(7, 42)).toBe(7);
  });
});
