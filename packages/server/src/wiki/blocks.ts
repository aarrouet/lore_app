/**
 * The blocks part of an entry's page: each slot the entry's type has (ethos, traditions,
 * tenets, laws, traits...), with what is picked at the time cursor t and every dated pick.
 */
import { type Block, type RangeSpans, compareSlots, isValidAt } from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import type { Ref } from "./view.js";

type Formatter = {
  range: (spans: RangeSpans | undefined | null) => string | null;
  text: (spans: RangeSpans | undefined | null) => string;
};

export function blockSummary(b: Block, names: Map<string, string>) {
  return {
    id: b.id,
    name: b.name,
    meaning: b.meaning,
    slot: b.slot,
    kind: b.kind ?? null,
    requires: b.requires?.text ?? null,
    conflicts: [...b.incompatible, ...(b.opposite ? [b.opposite] : [])].map((x) => names.get(x) ?? x),
    rule: b.rule ?? null,
    hidden: b.hidden,
  };
}

export function blocksView(w: WorldDb, id: string, t: number, ref: (id: string) => Ref, fmt: Formatter) {
  const entry = w.getEntry(id);
  const slots = w.blocks.slots().filter((s) => s.appliesTo.some((ty) => w.typeIsA(entry.type, ty)));
  if (!slots.length) return null;
  const blocks = new Map(w.blocks.blocks().map((b) => [b.id, b]));
  const names = new Map([...blocks.values()].map((b) => [b.id, b.name]));
  const picks = w.blocks.picks("WHERE entry_id = ?", [id]);
  const issues = w.blocks.issues(id);
  const unmet = new Set(issues.filter((i) => i.code === "requirement-unmet").map((i) => i.pick));
  const alive = isValidAt(entry.time, t);
  const groups: { group: string; slots: unknown[] }[] = [];
  for (const s of slots) {
    const view = {
      slot: { id: s.id, name: s.name, mode: s.mode, softLimit: s.softLimit ?? null, from: s.from },
      picks: picks
        .filter((p) => p.slot === s.id)
        .map((p) => {
          const b = blocks.get(p.block);
          return {
            id: p.id,
            block: b
              ? blockSummary(b, names)
              : {
                  id: p.block,
                  name: p.block,
                  meaning: "",
                  slot: s.id,
                  kind: null,
                  requires: null,
                  conflicts: [],
                  rule: null,
                  hidden: false,
                },
            note: p.note ?? null,
            time: fmt.range(p.spans),
            timeText: fmt.text(p.spans),
            current: alive && isValidAt(p.valid, t),
            unmet: unmet.has(p.id),
          };
        }),
    };
    const g = groups.find((x) => x.group === s.group);
    if (g) g.slots.push(view);
    else groups.push({ group: s.group, slots: [view] });
  }
  const presets = w.blocks
    .presets()
    .filter((p) => w.typeIsA(entry.type, p.appliesTo))
    .map((p) => ({
      id: p.id,
      name: p.name,
      meaning: p.meaning,
      blocks: p.blocks.map((b) => names.get(b) ?? b),
    }));
  return {
    groups,
    presets,
    issues: issues.map((i) => ({ code: i.code, message: i.message, pick: i.pick })),
    /** Entries of the same kind, to copy from or compare with. */
    kinds: [...new Set(slots.flatMap((s) => s.appliesTo))],
    ref: ref(id),
  };
}

/** Two entries side by side, slot by slot, at t (or every pick when t is null). */
export function compareView(w: WorldDb, a: string, b: string, t: number | null, ref: (id: string) => Ref) {
  const ea = w.getEntry(a);
  const eb = w.getEntry(b);
  const slots = w.blocks
    .slots()
    .filter(
      (s) =>
        s.appliesTo.some((ty) => w.typeIsA(ea.type, ty)) || s.appliesTo.some((ty) => w.typeIsA(eb.type, ty)),
    );
  const names = new Map(w.blocks.blocks().map((x) => [x.id, x.name]));
  const rows = compareSlots(
    slots,
    w.blocks.picks("WHERE entry_id = ?", [a]),
    w.blocks.picks("WHERE entry_id = ?", [b]),
    t,
  );
  const name = (ids: string[]) => ids.map((id) => ({ id, name: names.get(id) ?? id }));
  return {
    a: ref(a),
    b: ref(b),
    rows: rows.map((r) => ({
      slot: { id: r.slot.id, name: r.slot.name, group: r.slot.group },
      a: name(r.a),
      b: name(r.b),
      same: r.same,
    })),
  };
}

export type BlocksView = NonNullable<ReturnType<typeof blocksView>>;
