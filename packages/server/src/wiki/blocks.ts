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

/**
 * What an entry inherits at t, slot by slot, in the slots where it picks nothing itself: a faith
 * takes its religion's doctrines, a religion its family's. The nearest ancestor (in the hierarchy
 * at t) that has the slot and picks something in it wins.
 */
export function inheritedAt(
  w: WorldDb,
  id: string,
  t: number,
): Map<string, { from: string; blocks: string[] }> {
  const out = new Map<string, { from: string; blocks: string[] }>();
  const entry = w.getEntry(id);
  if (!isValidAt(entry.time, t)) return out;
  const slots = w.blocks.slots();
  const has = (type: string, slot: string) =>
    slots.some((s) => s.id === slot && s.appliesTo.some((ty) => w.typeIsA(type, ty)));
  const own = new Set(
    w.blocks
      .picks("WHERE entry_id = ?", [id])
      .filter((p) => isValidAt(p.valid, t))
      .map((p) => p.slot),
  );
  const ancestors = w.breadcrumbAt(id, t).slice(0, -1).reverse();
  for (const up of ancestors) {
    const e = w.getEntry(up);
    if (!isValidAt(e.time, t)) continue;
    for (const p of w.blocks.picks("WHERE entry_id = ?", [up])) {
      if (own.has(p.slot) || !isValidAt(p.valid, t) || !has(entry.type, p.slot) || !has(e.type, p.slot))
        continue;
      const got = out.get(p.slot);
      if (got && got.from !== up) continue;
      if (got) got.blocks.push(p.block);
      else out.set(p.slot, { from: up, blocks: [p.block] });
    }
  }
  return out;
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
  const inherited = inheritedAt(w, id, t);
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
      /** What the entry takes from its religion or family here, when it picks nothing itself. */
      inherited: (() => {
        const got = inherited.get(s.id);
        if (!got) return null;
        return {
          from: ref(got.from),
          blocks: got.blocks.flatMap((b) => {
            const block = blocks.get(b);
            return block ? [blockSummary(block, names)] : [];
          }),
        };
      })(),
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
  /** Own picks, plus at a date what the entry inherits where it picks nothing itself. */
  const picksOf = (id: string) => {
    const own = w.blocks.picks("WHERE entry_id = ?", [id]);
    if (t === null) return own;
    const extra = [...inheritedAt(w, id, t)].flatMap(([slot, x]) =>
      x.blocks.map((block, i) => ({
        id: `inherited:${id}:${slot}:${i}`,
        entry: id,
        slot,
        block,
        valid: { start: null, end: null },
      })),
    );
    return [...own, ...extra];
  };
  const rows = compareSlots(slots, picksOf(a), picksOf(b), t);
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
