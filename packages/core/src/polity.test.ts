import { describe, expect, it } from "vitest";
import { type PolityData, checkPolities, memberKind } from "./polity.js";

const Y = 31_556_952;
const yr = (y: number) => y * Y;
const range = (a: number | null, b: number | null) => ({
  start: a === null ? null : yr(a),
  end: b === null ? null : yr(b),
});
const entries: Record<
  string,
  { type: string; title: string; time?: { start: number | null; end: number | null } }
> = {
  norvic: { type: "state", title: "Norvic", time: range(100, 500) },
  elden: { type: "state", title: "Elden", time: range(100, null) },
  vale: { type: "region", title: "The Vale", time: range(0, null) },
  aria: { type: "person", title: "Aria", time: range(120, 180) },
  bren: { type: "person", title: "Bren", time: range(150, 230) },
  norvish: { type: "culture", title: "Norvish", time: range(0, null) },
  sun: { type: "religion", title: "Sun Church", time: range(0, null) },
};
const parents: Record<string, string> = {
  region: "place",
  state: "polity",
  culture: "group",
  religion: "group",
};
const typeIsA = (type: string, anc: string) => type === anc || parents[type] === anc;
const info = (id: string) => entries[id];
const empty: PolityData = { memberships: [], reigns: [], offices: [], subjects: [] };
const codes = (d: Partial<PolityData>, lives?: Parameters<typeof checkPolities>[3]) =>
  checkPolities({ ...empty, ...d }, info, typeIsA, lives).map((i) => i.code);

describe("polity checks", () => {
  it("tells members apart by their type", () => {
    expect(memberKind("culture", typeIsA)).toBe("culture");
    expect(memberKind("religion", typeIsA)).toBe("faith");
    expect(memberKind("person", typeIsA)).toBe("person");
    expect(memberKind("region", typeIsA)).toBe("other");
  });

  it("accepts reigns that follow each other, and flags ones that overlap", () => {
    expect(
      codes({
        reigns: [
          { id: "a", polity: "norvic", rulers: ["aria"], valid: range(140, 170) },
          { id: "b", polity: "norvic", rulers: ["bren"], valid: range(170, 200) },
        ],
      }),
    ).toEqual([]);
    expect(
      codes({
        reigns: [
          { id: "a", polity: "norvic", rulers: ["aria"], valid: range(140, 175) },
          { id: "b", polity: "norvic", rulers: ["bren"], valid: range(170, 200) },
        ],
      }),
    ).toEqual(["reign-overlap"]);
  });

  it("flags a reign that starts before its ruler is born, and a non-polity with rulers", () => {
    expect(
      codes({ reigns: [{ id: "a", polity: "norvic", rulers: ["aria"], valid: range(110, 150) }] }),
    ).toEqual(["outside-lifespan"]);
    expect(
      codes({ reigns: [{ id: "a", polity: "vale", rulers: ["aria"], valid: range(140, 150) }] }),
    ).toEqual(["not-a-polity"]);
  });

  it("flags a polity that ends up its own overlord", () => {
    expect(
      codes({
        subjects: [
          { id: "a", subject: "norvic", overlord: "elden", kind: "vassal", obligation: "normal" },
          { id: "b", subject: "elden", overlord: "norvic", kind: "tributary", obligation: "low" },
        ],
      }),
    ).toContain("subject-cycle");
  });

  it("flags a culture with a standing where it lives nowhere", () => {
    const m = { memberships: [{ id: "m", polity: "norvic", member: "norvish", standing: "primary" }] };
    expect(codes(m, () => false)).toEqual(["not-on-territory"]);
    expect(codes(m, () => true)).toEqual([]);
    expect(codes(m, () => undefined)).toEqual([]);
  });
});
