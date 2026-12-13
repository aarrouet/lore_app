/**
 * Create a parent, child or sibling from a person's page, optionally copying the person's
 * affiliations (religion, nation, house, home...). Each copied affiliation is checked against
 * the new person's life: one that did not exist then can be skipped, clipped or kept anyway.
 */
import { type DateSpan, type TimeRange, parseDate, rangeToText } from "@lore/core";
import { InputError } from "../errors.js";
import { type RelativeInput, RelativeInputSchema } from "./people-input.js";
import type { WorldDb } from "./world-db.js";

/** A person with no known death is checked over this many years of life. */
const ASSUMED_LIFE_YEARS = 80;
const YEAR = 365.25 * 86_400;

export interface Copyable {
  key: string;
  /** "member of House Arren", "species: Elf". */
  label: string;
  /** null: fits the new person's life; "partial": only part of it; "none": not at all. */
  issue: null | "partial" | "none";
  /** When the target existed, for the message. */
  targetTime: string | null;
}

function birthSpan(w: WorldDb, text: string): DateSpan {
  try {
    return parseDate(text, w.dateContext());
  } catch (err) {
    throw new InputError(`Birth: ${(err as Error).message}`);
  }
}

function overlap(a: TimeRange, b: TimeRange): TimeRange | null {
  const start = Math.max(a.start ?? -Infinity, b.start ?? -Infinity);
  const end = Math.min(a.end ?? Infinity, b.end ?? Infinity);
  return start < end ? { start, end } : null;
}

function covers(outer: TimeRange, inner: TimeRange): boolean {
  return (
    (outer.start ?? -Infinity) <= (inner.start ?? -Infinity) &&
    (outer.end ?? Infinity) >= (inner.end ?? Infinity)
  );
}

interface Item {
  key: string;
  label: string;
  range: TimeRange;
  startSpan: DateSpan | null;
  endSpan: DateSpan | null;
  apply: (newId: string, time: string | undefined) => void;
}

function items(w: WorldDb, person: string): Item[] {
  const fmtName = (id: string) => w.nameAt(id, w.getEntry(id).time?.start ?? 0);
  const out: Item[] = [];
  for (const r of w.allRelations(person)) {
    if (r.from_id !== person) continue;
    if (r.category !== "political" && r.category !== "location") continue;
    if (r.kind === "born_in") continue;
    const held = w.holding(r);
    const target = w.getEntry(r.to_id);
    const ownRange: TimeRange = {
      start: r.valid_start ?? target.time?.start ?? null,
      end: r.valid_end ?? target.time?.end ?? null,
    };
    out.push({
      key: `rel:${r.id}`,
      label: `${r.forward} ${fmtName(r.to_id)}`,
      range: { start: ownRange.start, end: ownRange.end ?? held.range.end ?? null },
      startSpan: (r.start_span ? JSON.parse(r.start_span) : target.timeStart) ?? null,
      endSpan: (r.end_span ? JSON.parse(r.end_span) : target.timeEnd) ?? null,
      apply: (newId, time) =>
        w.createRelation({
          kind: r.kind,
          from: newId,
          to: r.to_id,
          ...(r.role ? { role: r.role } : {}),
          ...(time ? { time } : {}),
        }),
    });
  }
  for (const v of w.fieldValues(person)) {
    if (v.field !== "species" || typeof v.value !== "object") continue;
    const target = w.getEntry(v.value.entry);
    const value = v.value;
    out.push({
      key: "field:species",
      label: `species: ${fmtName(value.entry)}`,
      range: target.time ?? { start: null, end: null },
      startSpan: target.timeStart ?? null,
      endSpan: target.timeEnd ?? null,
      apply: (newId) => {
        const fields = w.entryState(newId).fields;
        w.updateEntry(newId, { fields: [...fields, { field: "species", value }] });
      },
    });
  }
  return out;
}

/** What could be copied to a new relative born at `birth`, and which would not fit. */
export function previewRelative(w: WorldDb, person: string, birth: string): Copyable[] {
  if (!w.isPerson(person)) throw new InputError("Only people have relatives");
  const span = birthSpan(w, birth);
  const lifeRange: TimeRange = { start: span.start, end: span.start + Math.round(ASSUMED_LIFE_YEARS * YEAR) };
  const ctx = w.dateContext();
  return items(w, person).map((i) => {
    const o = overlap(i.range, lifeRange);
    return {
      key: i.key,
      label: i.label,
      issue: !o ? "none" : covers(i.range, lifeRange) ? null : "partial",
      targetTime: rangeToText(i.startSpan, i.endSpan, ctx) || null,
    };
  });
}

/** Create the relative and link it. Returns the new person's id. */
export function createRelative(w: WorldDb, person: string, raw: RelativeInput): string {
  const input = RelativeInputSchema.parse(raw);
  if (!w.isPerson(person)) throw new InputError("Only people have relatives");
  const span = birthSpan(w, input.birth);
  const source = w.getEntry(person);
  const ctx = w.dateContext();
  const available = new Map(items(w, person).map((i) => [i.key, i]));
  for (const c of input.copy)
    if (!available.has(c.key)) throw new InputError(`Nothing to copy as "${c.key}"`);
  let id = "";
  w.db.transaction(() => {
    id = w.createEntry({
      type: source.type,
      title: input.title,
      time: `${input.birth}..`,
      endKind: "unknown",
      ...(input.gender ? { fields: [{ field: "gender", value: input.gender }] } : {}),
    });
    if (input.relation === "parent")
      w.people.createParentage({ child: person, parent: id, kind: input.parentKind });
    else if (input.relation === "child")
      w.people.createParentage({ child: id, parent: person, kind: input.parentKind });
    else {
      const mine = w.people.parentages("WHERE child_id = ?", [person]);
      const chosen = input.siblingParents ? mine.filter((p) => input.siblingParents!.includes(p.id)) : mine;
      if (!chosen.length) w.people.addSiblings(person, id);
      for (const p of chosen) {
        const edit = w.people.parentageInput(p);
        w.people.createParentage({
          ...edit,
          child: id,
          legitimacy: [],
          separation: null,
          ...(p.kind === "biological" || p.kind === "created" ? { time: undefined } : {}),
        });
      }
    }
    for (const c of input.copy) {
      const item = available.get(c.key)!;
      let time: string | undefined;
      if (c.mode === "clip" && item.key.startsWith("rel:")) {
        const start = !item.startSpan || item.startSpan.start < span.start ? span : item.startSpan;
        time = rangeToText(start, item.endSpan, ctx);
      }
      item.apply(id, time);
    }
  })();
  return id;
}
