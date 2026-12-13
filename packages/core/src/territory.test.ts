import { describe, expect, it } from "vitest";
import { type Coverage, DEFAULT_LAYERS, type TerritoryData, checkCoverages } from "./territory.js";

const Y = 31_556_952; // a year in seconds, close enough for these tests
const yr = (y: number) => y * Y;
const entries: Record<
  string,
  { type: string; title: string; time?: { start: number | null; end: number | null } }
> = {
  vale: { type: "region", title: "The Vale", time: { start: yr(0), end: null } },
  norvic: { type: "state", title: "Norvic", time: { start: yr(100), end: yr(500) } },
  elden: { type: "state", title: "Elden", time: { start: yr(100), end: null } },
  norvish: { type: "culture", title: "Norvish", time: { start: yr(0), end: null } },
  eldish: { type: "culture", title: "Eldish", time: { start: yr(0), end: null } },
};
const parents: Record<string, string> = { region: "place", state: "polity", culture: "group" };
const typeIsA = (type: string, anc: string) => type === anc || parents[type] === anc;
const info = (id: string) => entries[id];

const cov = (c: Partial<Coverage> & Pick<Coverage, "id" | "layer" | "holder" | "strength">): Coverage => ({
  place: "vale",
  certainty: "certain",
  ...c,
});
const check = (coverages: Coverage[], zones: TerritoryData["zones"] = []) =>
  checkCoverages({ layers: [...DEFAULT_LAYERS], zones, coverages }, info, typeIsA).map((i) => i.code);

describe("coverage checks", () => {
  it("accepts shares that add up to 100% or less", () => {
    expect(
      check([
        cov({ id: "a", layer: "culture", holder: "norvish", strength: "major", share: 70 }),
        cov({ id: "b", layer: "culture", holder: "eldish", strength: "minor", share: 30 }),
      ]),
    ).toEqual([]);
  });

  it("flags shares above 100% only while they overlap", () => {
    const issues = checkCoverages(
      {
        layers: [...DEFAULT_LAYERS],
        zones: [],
        coverages: [
          cov({ id: "a", layer: "culture", holder: "norvish", strength: "major", share: 80 }),
          cov({
            id: "b",
            layer: "culture",
            holder: "eldish",
            strength: "minor",
            share: 40,
            valid: { start: yr(300), end: null },
          }),
        ],
      },
      info,
      typeIsA,
    );
    expect(issues.map((i) => [i.code, i.at])).toEqual([["over-100", yr(300)]]);
    expect(issues[0]?.message).toContain("120%");
  });

  it("flags two direct controls of the same whole area, unless disputed or shared", () => {
    const a = cov({ id: "a", layer: "control", holder: "norvic", strength: "direct" });
    const b = cov({ id: "b", layer: "control", holder: "elden", strength: "direct" });
    expect(check([a, b])).toEqual(["exclusive-overlap"]);
    expect(check([a, { ...b, certainty: "disputed" }])).toEqual([]);
    expect(
      check([
        { ...a, share: 60 },
        { ...b, share: 40 },
      ]),
    ).toEqual([]);
    expect(check([a, { ...b, strength: "occupied" }])).toEqual([]);
    // Once Norvic is gone (500), Elden can hold it alone.
    expect(check([a, { ...b, valid: { start: yr(500), end: null } }])).toEqual([]);
  });

  it("keeps zones apart from the whole place", () => {
    const zones = [{ id: "north", place: "vale", name: "North of the river" }];
    expect(
      check(
        [
          cov({ id: "a", layer: "control", holder: "norvic", strength: "direct" }),
          cov({ id: "b", layer: "control", holder: "elden", strength: "direct", zone: "north" }),
        ],
        zones,
      ),
    ).toEqual([]);
    expect(
      check(
        [cov({ id: "c", layer: "control", holder: "elden", strength: "direct", zone: "north", place: "x" })],
        zones,
      ),
    ).toEqual(["unknown-entry"]);
  });

  it("checks holder types, strengths and typed dates", () => {
    expect(check([cov({ id: "a", layer: "control", holder: "norvish", strength: "direct" })])).toEqual([
      "wrong-holder-type",
    ]);
    expect(check([cov({ id: "a", layer: "control", holder: "norvic", strength: "mostly" })])).toEqual([
      "unknown-strength",
    ]);
    expect(
      check([
        cov({
          id: "a",
          layer: "control",
          holder: "norvic",
          strength: "direct",
          valid: { start: yr(50), end: null },
        }),
      ]),
    ).toEqual(["outside-lifespan"]);
  });
});
