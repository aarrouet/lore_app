import { describe, expect, it } from "vitest";
import { type Transition, type TransitionEntryInfo, checkTransition, transitionRole } from "./transitions.js";

// Plain numbers stand in for seconds; a "day" is 10 units.
const day = (d: number) => ({ start: d * 10, end: d * 10 + 10 });
const tr = (kind: Transition["kind"], before: string[], after: string[], at = 100): Transition => ({
  id: "t",
  kind,
  valid: day(at),
  before: before.map((entry) => ({ entry })),
  after: after.map((entry) => ({ entry })),
});
const entries: Record<string, TransitionEntryInfo> = {
  czechoslovakia: { time: { start: 0, end: 1000 } }, // ends when day 100 starts
  czechia: { time: { start: 1000, end: null } },
  slovakia: { time: { start: 1000, end: null } },
  spain: { time: { start: 0, end: null } },
  dutch: { time: { start: 1000, end: null } },
  brittany: { time: { start: 0, end: 1010 } }, // last day typed as the day of the transition
  france: { time: { start: 0, end: null } },
  late: { time: { start: 2000, end: null } },
};
const info = (id: string) => entries[id];

describe("transition rules", () => {
  it("accepts a split whose old entry ends and new ones begin at the date", () => {
    expect(checkTransition(tr("split", ["czechoslovakia"], ["czechia", "slovakia"]), info)).toEqual([]);
  });

  it("needs two or more parts in a split", () => {
    const issues = checkTransition(tr("split", ["czechoslovakia"], ["czechia"]), info);
    expect(issues.map((i) => i.code)).toEqual(["side-count"]);
  });

  it("keeps the old entry alive in a breakaway", () => {
    expect(checkTransition(tr("breakaway", ["spain"], ["dutch"]), info)).toEqual([]);
    const wrong = checkTransition(tr("breakaway", ["czechoslovakia"], ["dutch"]), info);
    expect(wrong.map((i) => i.code)).toEqual(["should-continue"]);
  });

  it("accepts an end typed as the day of the transition", () => {
    expect(checkTransition(tr("absorption", ["brittany"], ["france"]), info)).toEqual([]);
  });

  it("flags entries whose dates disagree", () => {
    const issues = checkTransition(tr("succession", ["spain"], ["late"]), info);
    expect(issues.map((i) => [i.code, i.entry])).toEqual([
      ["should-end", "spain"],
      ["should-begin", "late"],
    ]);
  });

  it("refuses a dissolution with successors and an entry on both sides", () => {
    expect(checkTransition(tr("dissolution", ["czechoslovakia"], ["czechia"]), info)[0]?.code).toBe(
      "side-count",
    );
    expect(checkTransition(tr("merger", ["spain", "france"], ["france"]), info).map((i) => i.code)).toContain(
      "same-entry-both-sides",
    );
  });

  it("names each entry's role", () => {
    const split = tr("split", ["czechoslovakia"], ["czechia", "slovakia"]);
    expect(transitionRole(split, "czechoslovakia")).toBe("fate");
    expect(transitionRole(split, "czechia")).toBe("origin");
    const breakaway = tr("breakaway", ["spain"], ["dutch"]);
    expect(transitionRole(breakaway, "spain")).toBe("lost");
    const absorption = tr("absorption", ["brittany"], ["france"]);
    expect(transitionRole(absorption, "france")).toBe("gained");
    expect(transitionRole(absorption, "spain")).toBeUndefined();
  });
});
