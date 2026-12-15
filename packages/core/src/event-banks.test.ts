import { describe, expect, it } from "vitest";
import {
  DEFAULT_BLOCKS,
  DEFAULT_FIELDS,
  DEFAULT_PRESETS,
  DEFAULT_SLOTS,
  EVENT_BLOCKS,
  EVENT_KINDS,
  EVENT_PRESETS,
  EVENT_SLOTS,
  SUBKIND_SLOTS,
  guessEventKind,
  subkindId,
} from "./index.js";

describe("event banks", () => {
  it("gives events 12 kinds, each opening its subkinds, and joins the library with unique ids", () => {
    const kinds = EVENT_BLOCKS.filter((b) => b.slot === "event-kind");
    expect(kinds.map((b) => b.name)).toEqual([
      "Conflict",
      "Politics",
      "Faith",
      "Discovery",
      "Culture",
      "Economy",
      "Disaster",
      "Founding",
      "Migration",
      "Life",
      "Supernatural",
      "Revolution",
    ]);
    for (const kind of Object.values(EVENT_KINDS)) {
      const sub = EVENT_SLOTS.find((s) => s.id === SUBKIND_SLOTS[kind]);
      expect(sub?.when).toEqual([kind]);
      expect(EVENT_BLOCKS.filter((b) => b.slot === sub!.id).length).toBeGreaterThan(3);
    }
    const ids = DEFAULT_BLOCKS.map((b) => b.id);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    const slots = DEFAULT_SLOTS.map((s) => s.id);
    expect(new Set(slots).size).toBe(slots.length);
    // Every bank has options, every preset names real blocks.
    for (const s of EVENT_SLOTS)
      if (!s.from.length)
        expect(
          EVENT_BLOCKS.some((b) => b.slot === s.id),
          s.id,
        ).toBe(true);
    const known = new Set(ids);
    for (const p of [...EVENT_PRESETS, ...DEFAULT_PRESETS])
      for (const b of p.blocks) expect(known.has(b), `${p.id}: ${b}`).toBe(true);
    expect(EVENT_PRESETS.map((p) => p.name)).toContain("Pitched battle");
    expect(DEFAULT_FIELDS.filter((f) => f.type === "event").map((f) => f.key)).toEqual(
      expect.arrayContaining(["outcome", "casualties", "victor", "founded", "recurs"]),
    );
  });

  it("guesses a kind from clear titles only", () => {
    expect(guessEventKind("Battle of Hastings")).toEqual([EVENT_KINDS.conflict, subkindId("Battle")]);
    expect(guessEventKind("Siege of Orléans")?.[1]).toBe("evsub-siege");
    expect(guessEventKind("Treaty of Verdun")?.[0]).toBe(EVENT_KINDS.politics);
    expect(guessEventKind("Peace of Westphalia")?.[1]).toBe("evsub-treaty");
    expect(guessEventKind("Death of Alexander the Great")?.[0]).toBe(EVENT_KINDS.life);
    expect(guessEventKind("Thirty Years' War")?.[1]).toBe("evsub-war");
    expect(guessEventKind("English Civil War")?.[1]).toBe("evsub-civil-war");
    expect(guessEventKind("Black Death")?.[0]).toBe(EVENT_KINDS.disaster);
    expect(guessEventKind("Hijra")).toBeUndefined();
    expect(guessEventKind("Warsaw Pact")).toBeUndefined();
  });
});
