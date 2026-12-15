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
import { DEFAULT_FIELDS } from "./defaults.js";
import { FORM_PARENTS, PLACE_TYPE_DEFAULTS } from "./place-banks.js";

const Y = 31_556_952;
const range = (a: number | null, b: number | null) => ({
  start: a === null ? null : a * Y,
  end: b === null ? null : b * Y,
});
const entries: Record<
  string,
  { type: string; title: string; time?: { start: number | null; end: number | null } }
> = {
  norvish: { type: "group", title: "Norvish", time: range(0, null) },
  eldish: { type: "group", title: "Eldish", time: range(0, null) },
  aria: { type: "person", title: "Aria", time: range(120, 180) },
  vale: { type: "region", title: "The Vale", time: range(0, null) },
};
const parents: Record<string, string> = { region: "place" };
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
// Norvish and Eldish are groups of the Culture kind: their culture banks open with it.
const cultures: Pick[] = ["norvish", "eldish"].map((entry) => ({
  id: `kind-${entry}`,
  entry,
  slot: "group-kind",
  block: "kind-culture",
}));
const codes = (picks: Pick[], covers?: Parameters<typeof checkPicks>[3]) =>
  checkPicks({ ...library, picks: [...cultures, ...picks] } as BlockData, info, typeIsA, covers).map(
    (i) => i.code,
  );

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

  it("gives people a nature, callings and about fifty banks in seven families, all linked up", () => {
    const ids = new Set(DEFAULT_BLOCKS.map((b) => b.id));
    const person = DEFAULT_SLOTS.filter((s) => s.appliesTo.includes("person"));
    expect(person.length).toBeGreaterThanOrEqual(50);
    expect(new Set(person.map((s) => s.group))).toEqual(
      new Set([
        "Nature and callings",
        "Standing",
        "Mind",
        "Body",
        "Skill",
        "Supernatural",
        "Renown",
        "Calling",
      ]),
    );
    expect(DEFAULT_BLOCKS.filter((b) => b.slot === "nature")).toHaveLength(8);
    expect(DEFAULT_BLOCKS.filter((b) => b.slot === "calling").length).toBeGreaterThanOrEqual(10);
    for (const s of DEFAULT_SLOTS) {
      for (const w of s.when) expect(ids.has(w), `${s.id} opens with ${w}`).toBe(true);
      if (s.default) expect(DEFAULT_BLOCKS.find((b) => b.id === s.default)?.slot).toBe(s.id);
      if (!s.from.length)
        expect(
          DEFAULT_BLOCKS.some((b) => b.slot === s.id),
          `${s.id} has options`,
        ).toBe(true);
    }
    for (const b of DEFAULT_BLOCKS) {
      for (const x of [...(b.requires?.blocks ?? []), ...b.suggestedWith])
        expect(ids.has(x), `${b.id} -> ${x}`).toBe(true);
    }
    for (const f of DEFAULT_FIELDS)
      for (const w of f.when ?? []) expect(ids.has(w), `${f.key} opens with ${w}`).toBe(true);
  });
});

describe("place banks", () => {
  it("gives places 10 forms, 14 functions and about sixty banks in nine families", () => {
    const place = DEFAULT_SLOTS.filter((s) => s.appliesTo.includes("place"));
    expect(place.length).toBeGreaterThanOrEqual(60);
    expect(new Set(place.map((s) => s.group))).toEqual(
      new Set([
        "Form and functions",
        "Standing",
        "Land and nature",
        "Built form",
        "Life",
        "Supernatural",
        "Renown",
        "Function",
        "Map presence",
      ]),
    );
    expect(DEFAULT_BLOCKS.filter((b) => b.slot === "form")).toHaveLength(10);
    expect(DEFAULT_BLOCKS.filter((b) => b.slot === "function").length).toBeGreaterThanOrEqual(13);
    const ids = new Set(DEFAULT_BLOCKS.map((b) => b.id));
    for (const proposal of Object.values(PLACE_TYPE_DEFAULTS))
      for (const b of proposal) expect(ids.has(b), b).toBe(true);
    for (const [form, parents] of Object.entries(FORM_PARENTS))
      for (const x of [form, ...parents]) expect(ids.has(x), x).toBe(true);
    // Climate flows down the tree; a ruin's condition does not.
    expect(DEFAULT_SLOTS.find((s) => s.id === "place-climate")?.inherit).toBe(true);
    expect(DEFAULT_SLOTS.find((s) => s.id === "condition")?.inherit).toBe(false);
  });
});

describe("people banks", () => {
  const P = (slot: string, block: string, valid?: { start: number | null; end: number | null }) =>
    pick("aria", slot, block, valid);
  it("flags a nature's bank picked while the person had another nature, and a missing calling", () => {
    expect(codes([P("divine-domain", "domain-war")])).toEqual(["closed-slot"]);
    expect(
      codes([
        P("nature", "nature-divine", range(150, null)),
        P("divine-domain", "domain-war", range(160, null)),
      ]),
    ).toEqual([]);
    expect(
      codes([
        P("nature", "nature-divine", range(150, null)),
        P("divine-domain", "domain-war", range(130, 140)),
      ]),
    ).toEqual(["closed-slot"]);
    expect(codes([P("magic-aptitude", "aptitude-archmage")])).toEqual(["requirement-unmet"]);
    expect(codes([P("calling", "calling-mage"), P("magic-aptitude", "aptitude-archmage")])).toEqual([]);
  });

  it("counts the default nature, flags conflicts across banks and picks outside a life", () => {
    expect(codes([P("vulnerability", "weak-iron")])).toEqual([]);
    expect(codes([P("estate", "estate-royalty"), P("legal-status", "legal-enslaved")])).toEqual([
      "incompatible",
    ]);
    expect(codes([P("wealth", "wealth-rich", range(190, 200))])).toEqual(["outside-life"]);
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
