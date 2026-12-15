import { describe, expect, it } from "vitest";
import { DEFAULT_TYPES, GREGORIAN_STANDARD, type Calendar } from "@lore/core";
import { countWithChildren, dateContext, isA, joinRange, parseCursor, splitRange, typeTree } from "./time.js";

const julian: Calendar = {
  ...GREGORIAN_STANDARD,
  id: "julian",
  name: "Julian",
  isStandard: false,
  epochDay: -2,
  leap: { month: 1, days: 1, rules: [{ every: 4, offset: 0, isLeap: true }] },
};
const ctx = dateContext([GREGORIAN_STANDARD, julian], GREGORIAN_STANDARD.id);

describe("time cursor", () => {
  it("reads years, full dates, BC years and other calendars", () => {
    expect(parseCursor("1574", ctx)).toMatchObject({ ok: true, label: "1574" });
    expect(parseCursor("1453-05-29", ctx)).toMatchObject({ ok: true, label: "29 May 1453" });
    expect(parseCursor("44 BC", ctx)).toMatchObject({ ok: true, label: "44 BC" });
    const j = parseCursor("julian:1582-10-05", ctx);
    const g = parseCursor("1582-10-15", ctx);
    expect(j.ok && g.ok && j.t === g.t).toBe(true);
  });

  it("puts the cursor at the start of what was typed", () => {
    const year = parseCursor("1574", ctx);
    const day = parseCursor("1574-01-01", ctx);
    expect(year.ok && day.ok && year.t === day.t).toBe(true);
  });

  it("explains text it cannot read", () => {
    const bad = parseCursor("next tuesday", ctx);
    expect(bad.ok).toBe(false);
    expect(parseCursor("1700-02-29", ctx).ok).toBe(false);
  });
});

describe("types", () => {
  it("knows a state is a polity and builds a tree", () => {
    expect(isA(DEFAULT_TYPES, "state", "polity")).toBe(true);
    expect(isA(DEFAULT_TYPES, "state", "place")).toBe(false);
    const tree = typeTree(DEFAULT_TYPES);
    expect(tree).toHaveLength(DEFAULT_TYPES.length);
    const polity = tree.findIndex((n) => n.type.id === "polity");
    const state = tree.findIndex((n) => n.type.id === "state");
    expect(state).toBeGreaterThan(polity);
    expect(tree[polity]!.depth).toBe(0);
  });

  it("has no old place or person subtypes: natures and forms replaced them", () => {
    expect(DEFAULT_TYPES.some((t) => ["city", "region", "character", "deity"].includes(t.id))).toBe(false);
  });

  it("counts sub-types with their parent", () => {
    expect(countWithChildren(DEFAULT_TYPES, { state: 3, tribe: 2, place: 4 }, "polity")).toBe(5);
  });
});

describe("start and end boxes", () => {
  it("splits and joins range text", () => {
    expect(splitRange("1519..1556")).toEqual({ start: "1519", end: "1556" });
    expect(splitRange("1519..")).toEqual({ start: "1519", end: "" });
    expect(splitRange("1453-05-29")).toEqual({ start: "1453-05-29", end: "" });
    expect(joinRange("1519", "", false)).toBe("1519..");
    expect(joinRange("1453-05-29", "", true)).toBe("1453-05-29");
    expect(joinRange("44 BC", "14", false)).toBe("44 BC..14");
    expect(joinRange("", "", false)).toBe("");
  });
});
