import { describe, expect, it } from "vitest";
import { DEFAULT_RELATION_KINDS } from "./defaults.js";
import { relationHoldsAt, relationRange } from "./relations.js";

// Years stand in for seconds: the rule only compares numbers.
const pepin = { start: 714, end: 768 };
const charlemagne = { start: 742, end: 814 };
const alcuin = { start: 735, end: 804 };

describe("when a relation holds", () => {
  it("starts when the later entry begins if no start is typed", () => {
    expect(relationRange(undefined, pepin, charlemagne, "permanent").range.start).toBe(742);
    expect(relationRange(undefined, pepin, charlemagne, "permanent").startSource).toBe("to");
  });

  it("keeps permanent relations after a death: Charlemagne stays Pepin's son", () => {
    const r = relationRange(undefined, pepin, charlemagne, "permanent");
    expect(r.range).toEqual({ start: 742, end: null });
    expect(relationHoldsAt(800, undefined, pepin, charlemagne, "permanent")).toBe(true);
    expect(relationHoldsAt(2000, undefined, pepin, charlemagne, "permanent")).toBe(true);
  });

  it("ends lasting relations with the first entry to end", () => {
    const r = relationRange(undefined, charlemagne, alcuin, "lasting");
    expect(r.range).toEqual({ start: 742, end: 804 });
    expect(r.endSource).toBe("to");
    expect(relationHoldsAt(805, undefined, charlemagne, alcuin, "lasting")).toBe(false);
  });

  it("uses typed dates, and moves a start typed too early", () => {
    expect(relationRange({ start: 782, end: 792 }, charlemagne, alcuin, "lasting").range).toEqual({
      start: 782,
      end: 792,
    });
    expect(relationRange({ start: 700, end: null }, charlemagne, alcuin, "lasting").range.start).toBe(742);
    // A typed end also stops a permanent relation (an annulled adoption).
    expect(relationRange({ start: null, end: 760 }, pepin, charlemagne, "permanent").range.end).toBe(760);
  });

  it("keeps the relation's own dates when they cannot overlap the lifespans", () => {
    // Caesar adopted Octavian in his will, after his death.
    const caesar = { start: -100, end: -44 };
    const octavian = { start: -63, end: 14 };
    const r = relationRange({ start: -44, end: null }, caesar, octavian, "permanent");
    expect(r.range).toEqual({ start: -44, end: null });
    const lasting = relationRange({ start: -40, end: -30 }, caesar, octavian, "lasting");
    expect(lasting.range).toEqual({ start: -40, end: -30 });
  });

  it("treats entries without dates as always existing", () => {
    expect(relationRange(undefined, undefined, undefined, "lasting").range).toEqual({
      start: null,
      end: null,
    });
  });

  it("marks family-of-origin and birth kinds as permanent, the rest as lasting", () => {
    const p = (id: string) => DEFAULT_RELATION_KINDS.find((k) => k.id === id)!.persistence;
    expect(p("parent_of")).toBe("permanent");
    expect(p("born_in")).toBe("permanent");
    expect(p("participated_in")).toBe("permanent");
    expect(p("friend_of")).toBe("lasting");
    expect(p("ruler_of")).toBe("lasting");
    expect(p("spouse_of")).toBe("lasting");
  });
});

describe("typed ends on lasting relations", () => {
  it("cannot outlive the entries", () => {
    // Peter the Great ruled the Tsardom "1682..1721", but the Tsardom ended in November 1721.
    const tsardom = { start: 1547, end: 1721.8 };
    const peter = { start: 1672, end: 1725 };
    const r = relationRange({ start: 1682, end: 1722 }, peter, tsardom, "lasting");
    expect(r.range.end).toBe(1721.8);
    expect(r.endSource).toBe("to");
  });
});
