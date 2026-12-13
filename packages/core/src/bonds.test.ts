import { describe, expect, it } from "vitest";
import { bondStateAt, bondWarnings, convertPersonRelations, informalPhases } from "./bonds.js";
import { EMPTY_PEOPLE, type Bond } from "./people.js";
import type { Relation } from "./world.js";

const bond: Bond = {
  id: "b1",
  a: "aldric",
  b: "mira",
  phases: [
    { layer: "informal", dir: "both", at: 1190, span: null, labels: ["acquaintance"], holder: "both" },
    { layer: "informal", dir: "both", at: 1195, span: null, labels: ["friend"], holder: "both" },
    { layer: "informal", dir: "both", at: 1200, span: null, labels: ["lover"], holder: "both" },
    { layer: "informal", dir: "both", at: 1210, span: null, labels: ["enemy"], holder: "both" },
    { layer: "attitude", dir: "ab", at: null, span: null, attitude: 0 },
    { layer: "attitude", dir: "ab", at: 1195, span: null, attitude: 1 },
    { layer: "attitude", dir: "ab", at: 1210, span: null, attitude: -2 },
    { layer: "attitude", dir: "ba", at: 1210, span: null, attitude: -2 },
    { layer: "sentiment", dir: "ab", at: 1200, span: null, labels: ["in love with"] },
  ],
  cohabitations: [{ valid: { start: 1200, end: 1210 } }],
};

describe("bonds", () => {
  it("reads every layer at a date", () => {
    const s = bondStateAt(bond, 1205);
    expect(s.informal?.labels).toEqual(["lover"]);
    expect(s.attitude).toEqual({ ab: 1, ba: null });
    expect(s.sentiments.ab).toEqual(["in love with"]);
    expect(s.cohabiting).toBe(true);
    const later = bondStateAt(bond, 1215);
    expect(later.informal?.labels).toEqual(["enemy"]);
    expect(later.former).toEqual(["acquaintance", "friend", "lover"]);
    expect(later.cohabiting).toBe(false);
    expect(bondStateAt(bond, 1215, { start: 1180, end: 1212 }).informal).toBeNull();
  });

  it("warns about likely mistakes", () => {
    const keys = (b: Bond, end: number | null) =>
      bondWarnings(b, { start: 1180, end }, { a: "A", b: "B" }).map((w) => w.key.split(":")[0]);
    expect(keys(bond, null)).toEqual([]);
    const odd: Bond = {
      ...bond,
      phases: [
        ...bond.phases,
        { layer: "informal", dir: "both", at: 1220, span: null, labels: ["lover"], holder: "both" },
        { layer: "sentiment", dir: "ab", at: 1220, span: null, labels: ["in love with", "hates"] },
      ],
      cohabitations: [{ valid: { start: 1200, end: null } }],
    };
    expect(keys(odd, 1230)).toEqual(["lovers-hostile", "love-hate", "cohabit-after-death"]);
  });

  it("merges overlapping informal relations into one line of phases", () => {
    const phases = informalPhases([
      { label: "friend", valid: { start: 10, end: 30 } },
      { label: "lover", valid: { start: 20, end: 25 } },
    ]);
    expect(phases.map((p) => [p.at, p.labels])).toEqual([
      [10, ["friend"]],
      [20, ["friend", "lover"]],
      [25, ["friend"]],
      [30, []],
    ]);
  });

  it("turns old person relations into the people model", () => {
    let i = 0;
    const rel = (kind: string, from: string, to: string, extra: Partial<Relation> = {}): Relation => ({
      id: `r${i++}`,
      kind,
      from,
      to,
      ...extra,
    });
    const { kept, people } = convertPersonRelations(
      [
        rel("parent_of", "pepin", "charles"),
        rel("parent_of", "caesar", "augustus", { role: "adoptive", valid: { start: -44, end: null } }),
        rel("sibling_of", "a", "b"),
        rel("spouse_of", "pepin", "bertrada"),
        rel("enemy_of", "x", "y", { valid: { start: 1, end: 5 } }),
        rel("mentor_of", "aristotle", "alexander"),
        rel("ruler_of", "pepin", "francia"),
      ],
      (id) => id !== "francia",
      () => `n${i++}`,
      EMPTY_PEOPLE,
    );
    expect(kept.map((r) => r.kind)).toEqual(["ruler_of"]);
    expect(people.parentages.map((p) => [p.child, p.parent ?? "?", p.kind])).toEqual([
      ["charles", "pepin", "biological"],
      ["augustus", "caesar", "adoptive"],
      ["a", "?", "biological"],
      ["b", "?", "biological"],
    ]);
    expect(people.unnamedParents).toHaveLength(1);
    expect(people.partnerships[0]?.forms[0]?.value).toBe("married");
    expect(people.roles[0]).toMatchObject({ kind: "mentor", holder: "aristotle", other: "alexander" });
    expect(people.bonds[0]?.phases.map((p) => p.labels)).toEqual([["enemy"], []]);
  });
});
