import { describe, expect, it } from "vitest";
import { containsRange, isValidAt, overlaps } from "./index.js";

describe("time rule", () => {
  const war = { start: 100, end: 200 };

  it("is valid from start (included) to end (excluded)", () => {
    expect(isValidAt(war, 99)).toBe(false);
    expect(isValidAt(war, 100)).toBe(true);
    expect(isValidAt(war, 199)).toBe(true);
    expect(isValidAt(war, 200)).toBe(false);
  });

  it("treats missing bounds and missing ranges as unlimited", () => {
    expect(isValidAt({ start: null, end: 10 }, -1e12)).toBe(true);
    expect(isValidAt({ start: 10, end: null }, 1e12)).toBe(true);
    expect(isValidAt(undefined, 0)).toBe(true);
  });

  it("detects overlaps with a visible window", () => {
    expect(overlaps(war, 0, 100)).toBe(false);
    expect(overlaps(war, 0, 101)).toBe(true);
    expect(overlaps(war, 199, 300)).toBe(true);
    expect(overlaps(war, 200, 300)).toBe(false);
    expect(overlaps({ start: null, end: null }, 5, 6)).toBe(true);
  });

  it("checks containment", () => {
    expect(containsRange(war, { start: 120, end: 150 })).toBe(true);
    expect(containsRange(war, { start: 90, end: 150 })).toBe(false);
    expect(containsRange(war, { start: 120, end: null })).toBe(false);
    expect(containsRange({ start: null, end: null }, { start: null, end: null })).toBe(true);
  });
});
