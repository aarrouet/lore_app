import { describe, expect, it } from "vitest";
import {
  type BlockData,
  DEFAULT_BLOCKS,
  DEFAULT_PRESETS,
  DEFAULT_SLOTS,
  type Pick,
  RULES,
  checkPicks,
  compareSlots,
} from "./blocks.js";

const Y = 31_556_952;
const range = (a: number | null, b: number | null) => ({
  start: a === null ? null : a * Y,
  end: b === null ? null : b * Y,
});
const entries: Record<
  string,
  { type: string; title: string; time?: { start: number | null; end: number | null } }
> = {
  norvish: { type: "culture", title: "Norvish", time: range(0, null) },
  eldish: { type: "culture", title: "Eldish", time: range(0, null) },
  aria: { type: "person", title: "Aria", time: range(120, 180) },
  vale: { type: "region", title: "The Vale", time: range(0, null) },
};
const parents: Record<string, string> = { region: "place", culture: "group" };
const typeIsA = (type: string, anc: string) => type === anc || parents[type] === anc;
const info = (id: string) => entries[id];
const library = { slots: [...DEFAULT_SLOTS], blocks: [...DEFAULT_BLOCKS], presets: [...DEFAULT_PRESETS] };
let n = 0;
const pick = (
  entry: string,
  slot: string,
  block: string,
  valid?: { start: number | null; end: number | null },
): Pick => ({
  id: `p${n++}`,
  entry,
  slot,
  block,
  ...(valid ? { valid } : {}),
});
const codes = (picks: Pick[], covers?: Parameters<typeof checkPicks>[3]) =>
  checkPicks({ ...library, picks } as BlockData, info, typeIsA, covers).map((i) => i.code);

describe("the starting library", () => {
  it("is large, with unique ids and consistent links", () => {
    const ids = DEFAULT_BLOCKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    const slotIds = new Set(DEFAULT_SLOTS.map((s) => s.id));
    const count = (slot: string) => DEFAULT_BLOCKS.filter((b) => b.slot === slot).length;
    expect(count("tradition")).toBeGreaterThanOrEqual(40);
    expect(count("tenet")).toBeGreaterThanOrEqual(20);
    expect(
      DEFAULT_BLOCKS.filter((b) =>
        ["personality", "congenital", "education", "lifestyle", "health"].includes(b.slot),
      ).length,
    ).toBeGreaterThanOrEqual(60);
    for (const b of DEFAULT_BLOCKS) {
      expect(slotIds.has(b.slot), b.id).toBe(true);
      for (const other of [...b.incompatible, ...(b.opposite ? [b.opposite] : [])])
        expect(ids.includes(other), `${b.id} -> ${other}`).toBe(true);
      if (b.opposite) expect(DEFAULT_BLOCKS.find((x) => x.id === b.opposite)?.opposite).toBe(b.id);
      if (b.rule) expect(RULES[b.rule], b.id).toBeDefined();
    }
    for (const p of DEFAULT_PRESETS)
      for (const b of p.blocks) expect(ids.includes(b), `${p.id}: ${b}`).toBe(true);
  });
});

describe("pick checks", () => {
  it("accepts a sensible culture", () => {
    expect(
      codes([
        pick("norvish", "ethos", "ethos-courtly"),
        pick("norvish", "tradition", "trad-chivalry"),
        pick("norvish", "tradition", "trad-storytellers"),
      ]),
    ).toEqual([]);
  });

  it("flags two picks in a one-choice slot only while they overlap", () => {
    expect(
      codes([
        pick("norvish", "marriage-norm", "norm-monogamy", range(null, 1310)),
        pick("norvish", "marriage-norm", "norm-polygyny", range(1310, null)),
      ]),
    ).toEqual([]);
    expect(
      codes([
        pick("norvish", "marriage-norm", "norm-monogamy", range(null, 1320)),
        pick("norvish", "marriage-norm", "norm-polygyny", range(1310, null)),
      ]),
    ).toEqual(["two-in-one"]);
  });

  it("flags more traditions than the usual most, opposites, and the wrong kind of entry", () => {
    const six = [
      "trad-chivalry",
      "trad-storytellers",
      "trad-scholars",
      "trad-feasting",
      "trad-archers",
      "trad-duelling",
    ];
    expect(codes(six.map((b) => pick("norvish", "tradition", b)))).toEqual(["over-limit"]);
    expect(codes([pick("aria", "personality", "brave"), pick("aria", "personality", "craven")])).toEqual([
      "incompatible",
    ]);
    expect(codes([pick("vale", "ethos", "ethos-warlike")])).toEqual(["wrong-type"]);
    expect(codes([pick("norvish", "ethos", "brave")])).toEqual(["wrong-slot"]);
  });

  it("lets a faith's virtues be personality traits", () => {
    entries.sun = { type: "religion", title: "Sun Church", time: range(0, null) };
    parents.religion = "group";
    expect(codes([pick("sun", "virtue", "humble")])).toEqual([]);
  });

  it("shows unmet requirements without blocking", () => {
    const p = [pick("norvish", "tradition", "trad-seafarers")];
    expect(codes(p, () => false)).toEqual(["requirement-unmet"]);
    expect(codes(p, () => true)).toEqual([]);
  });

  it("compares two entries slot by slot", () => {
    const a = [pick("norvish", "ethos", "ethos-courtly"), pick("norvish", "tradition", "trad-chivalry")];
    const b = [pick("eldish", "ethos", "ethos-courtly"), pick("eldish", "tradition", "trad-seafarers")];
    expect(compareSlots(DEFAULT_SLOTS, a, b, null).map((r) => [r.slot.id, r.same])).toEqual([
      ["ethos", true],
      ["tradition", false],
    ]);
  });
});
