/**
 * The event parts of a page: an event's kind, participants by side, places and things, what it
 * changed and the warnings it raises; and, on anyone else's page, the events they took part in.
 */
import {
  COMMON_EVENT_ROLES,
  type DateSpan,
  EVENT_PLACE_ROLES,
  EVENT_ROLES,
  EVENT_THING_ROLES,
  SIDE_RESULTS,
  SUBKIND_SLOTS,
  isValidAt,
  overlaps,
  subkindId,
} from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import type { Ref, makeFormatter } from "./view.js";

type Fmt = ReturnType<typeof makeFormatter>;

/** A change an event can explain, read the same way whatever its table. */
export interface ChangeRow {
  kind: "coverage" | "reign" | "office" | "membership" | "pick" | "start" | "end";
  row: string;
  /** The entry the change is about (the ruler, the member, the place founded). */
  subject: string;
  /** The entry on the other side, if any (the polity, the place held). */
  object: string | null;
  label: string;
  start: number | null;
  end: number | null;
  start_span: string | null;
  end_span: string | null;
}

const YEAR = 31_556_952;

/**
 * Every change of these kinds, or those whose date (start, or end) falls in [from, to). Most
 * recent first is up to the caller.
 */
export function changeRows(
  w: WorldDb,
  where: { rows?: { kind: string; row: string }[]; from?: number; to?: number },
) {
  const near = (col: string) => (where.from === undefined ? "1" : `(${col} >= @from AND ${col} < @to)`);
  const dated = `(${near("valid_start")} OR ${near("valid_end")})`;
  const sql = [
    `SELECT 'coverage' AS kind, c.id AS row, c.holder_id AS subject, c.place_id AS object,
       coalesce(l.name, c.layer) AS label, c.valid_start AS start, c.valid_end AS "end", c.start_span, c.end_span
       FROM coverages c LEFT JOIN layers l ON l.id = c.layer WHERE ${dated.replaceAll("valid_", "c.valid_")}`,
    `SELECT 'reign', g.id, coalesce((SELECT ruler_id FROM reign_rulers WHERE reign_id = g.id ORDER BY position LIMIT 1), g.polity_id),
       g.polity_id, coalesce(g.title, 'reign'), g.valid_start, g.valid_end, g.start_span, g.end_span
       FROM reigns g WHERE ${dated.replaceAll("valid_", "g.valid_")}`,
    `SELECT 'office', id, holder_id, polity_id, office, valid_start, valid_end, start_span, end_span FROM offices WHERE ${dated}`,
    `SELECT 'membership', id, member_id, polity_id, standing, valid_start, valid_end, start_span, end_span FROM memberships WHERE ${dated}`,
    `SELECT 'pick', p.id, p.entry_id, NULL, coalesce(b.name, p.block) || ' (' || coalesce(s.name, p.slot) || ')',
       p.valid_start, p.valid_end, p.start_span, p.end_span
       FROM picks p LEFT JOIN blocks b ON b.id = p.block LEFT JOIN slots s ON s.id = p.slot
       WHERE p.valid_start IS NOT NULL AND ${dated.replaceAll("valid_", "p.valid_")}`,
    `SELECT 'start', id, id, NULL, 'began', time_start, time_start, time_start_span, time_start_span FROM entries
       WHERE time_start IS NOT NULL AND ${near("time_start")}`,
    `SELECT 'end', id, id, NULL, 'ended', time_end, time_end, time_end_span, time_end_span FROM entries
       WHERE time_end IS NOT NULL AND ${near("time_end")}`,
  ].join("\nUNION ALL ");
  const all = w.db
    .prepare(
      `SELECT * FROM (${sql})${where.rows ? " WHERE kind || ':' || row IN (SELECT value FROM json_each(@keys))" : ""}`,
    )
    .all({
      from: where.from,
      to: where.to,
      keys: where.rows ? JSON.stringify(where.rows.map((r) => `${r.kind}:${r.row}`)) : undefined,
    }) as ChangeRow[];
  return all;
}

/** "Charlemagne: Emperor of the Holy Roman Empire, from 800". */
function describe(w: WorldDb, c: ChangeRow, at: number): string {
  const name = (id: string | null) => (id ? w.nameAt(id, at) : "");
  switch (c.kind) {
    case "coverage":
      return `${name(c.subject)}: ${c.label.toLowerCase()} of ${name(c.object)}`;
    case "reign":
      return `${name(c.subject)}: ${c.label} of ${name(c.object)}`;
    case "office":
      return `${name(c.subject)}: ${c.label} of ${name(c.object)}`;
    case "membership":
      return `${name(c.subject)}: ${c.label} in ${name(c.object)}`;
    case "pick":
      return `${name(c.subject)}: ${c.label}`;
    case "start":
      return `${w.getEntry(c.subject).title} began`;
    case "end":
      return `${w.getEntry(c.subject).title} ended`;
  }
}

export function eventView(w: WorldDb, id: string, t: number, ref: (id: string) => Ref, fmt: Fmt) {
  const e = w.getEntry(id);
  const held = w.blocks.held(id);
  const kind = [...held].find((b) => b.startsWith("evkind-"));
  const subSlot = kind ? SUBKIND_SLOTS[kind] : undefined;
  const subkind = subSlot
    ? w.blocks.picks("WHERE entry_id = ? AND slot = ?", [id, subSlot])[0]?.block
    : undefined;
  const at = e.time?.start ?? t;
  const span = (s: string | null) => (s ? (JSON.parse(s) as DateSpan) : null);

  const parts = w.events.parts(id).map((p) => ({
    id: p.id,
    part: p.part,
    entry: { ...ref(p.entry_id), name: w.nameAt(p.entry_id, at) },
    role: p.role,
    side: p.side,
    outcome: p.outcome,
    note: p.note,
  }));
  const sides = w.events.sides(id);

  w.events.pruneChanges();
  const linked = w.events.changes(id);
  const changes = changeRows(w, { rows: linked })
    .map((c) => ({
      kind: c.kind,
      row: c.row,
      subject: ref(c.subject),
      text: describe(w, c, c.start ?? at),
      date: fmt.range({
        start: span(c.start_span),
        end: c.kind === "start" || c.kind === "end" ? null : span(c.end_span),
      }),
      start: c.start,
      end: c.end,
    }))
    .sort((a, b) => (a.start ?? -Infinity) - (b.start ?? -Infinity));

  // Warnings: never refusals.
  const warnings: string[] = [];
  const time = e.time;
  const from = time?.start ?? null;
  const to = time?.end ?? (from !== null ? from + 1 : null);
  if (from !== null && to !== null) {
    for (const p of parts) {
      if (p.part === "thing") continue;
      const other = w.getEntry(p.entry.id);
      if (other.time && !overlaps(other.time, from, to))
        warnings.push(
          p.part === "place"
            ? `${other.title} does not exist at the time of this event.`
            : `${other.title} is not alive or does not exist during this event.`,
        );
    }
    const detail = w.eventDetail(id);
    if (detail?.location) {
      const place = w.getEntry(detail.location);
      if (place.time && !isValidAt(place.time, from))
        warnings.push(`${place.title}, where it happened, does not exist at the time.`);
    }
    if (detail?.parentEvent) {
      const parent = w.getEntry(detail.parentEvent);
      const pt = parent.time;
      if (pt && ((pt.start !== null && from < pt.start) || (pt.end !== null && to > pt.end)))
        warnings.push(`This event is dated outside ${parent.title}, which it is part of.`);
    }
    // A change linked to the event but dated more than a year away from it.
    for (const c of changes) {
      const dates = [c.start, c.kind === "start" ? null : c.end].filter((x): x is number => x !== null);
      if (dates.length && dates.every((d) => d < from - YEAR || d > to + YEAR))
        warnings.push(`${c.text} is dated away from this event (${c.date ?? "no date"}).`);
    }
    if (subkind === subkindId("Death")) {
      for (const p of parts.filter((x) => x.part === "participant" && (x.role === "the person" || !x.role))) {
        const other = w.getEntry(p.entry.id);
        if (!w.isPerson(p.entry.id)) continue;
        const end = other.time?.end ?? null;
        if (end === null || Math.abs(end - from) > YEAR)
          warnings.push(`${other.title}'s life does not end with this death.`);
      }
    }
    if (kind === "evkind-founding") {
      for (const v of w.fieldValues(id).filter((x) => x.field === "founded")) {
        if (typeof v.value !== "object") continue;
        const founded = w.getEntry(v.value.entry);
        const start = founded.time?.start ?? null;
        if (start === null || Math.abs(start - from) > YEAR)
          warnings.push(`${founded.title} does not start with this founding.`);
      }
    }
  }
  if (subkind === subkindId("Treaty")) {
    const signatories = parts.filter((p) => p.role === "signatory").length;
    if (signatories < 2 && sides.length < 2)
      warnings.push("A treaty usually has at least two signatories or two sides.");
  }

  const roles = [...(kind ? (EVENT_ROLES[kind] ?? []) : []), ...COMMON_EVENT_ROLES];
  return {
    kind: kind ?? null,
    subkind: subkind ?? null,
    participants: parts.filter((p) => p.part === "participant"),
    places: parts.filter((p) => p.part === "place"),
    things: parts.filter((p) => p.part === "thing"),
    sides,
    changes,
    warnings,
    suggestions: {
      roles,
      placeRoles: EVENT_PLACE_ROLES,
      thingRoles: EVENT_THING_ROLES,
      sideResults: SIDE_RESULTS,
    },
  };
}

/** Changes dated around the event that it could explain, nearest first. */
export function changeCandidates(w: WorldDb, id: string, t: number, fmt: Fmt) {
  const e = w.getEntry(id);
  const from = e.time?.start;
  if (from === null || from === undefined) return [];
  const to = e.time?.end ?? from + 1;
  const span = (s: string | null) => (s ? (JSON.parse(s) as DateSpan) : null);
  const linked = new Set(w.events.changes(id).map((c) => `${c.kind}:${c.row}`));
  const near = (c: ChangeRow) =>
    Math.min(
      ...[c.start, c.end]
        .filter((x): x is number => x !== null)
        .map((d) => (d < from ? from - d : d > to ? d - to : 0)),
    );
  return changeRows(w, { from: from - 2 * YEAR, to: to + 2 * YEAR })
    .filter((c) => !linked.has(`${c.kind}:${c.row}`) && c.subject !== id)
    .sort((a, b) => near(a) - near(b))
    .slice(0, 200)
    .map((c) => ({
      kind: c.kind,
      row: c.row,
      text: describe(w, c, c.start ?? t),
      date: fmt.range({
        start: span(c.start_span),
        end: c.kind === "start" || c.kind === "end" ? null : span(c.end_span),
      }),
    }));
}

/**
 * The events an entry took part in or was a place or thing of, oldest first, with its role:
 * a person's life timeline.
 */
export function lifeEvents(w: WorldDb, id: string, t: number, ref: (id: string) => Ref, fmt: Fmt) {
  return w.events
    .partsOf(id)
    .map((p) => {
      const ev = w.getEntry(p.event_id);
      return {
        id: p.id,
        part: p.part,
        event: ref(p.event_id),
        role: p.role,
        side: p.side,
        outcome: p.outcome,
        time: fmt.range({ start: ev.timeStart ?? null, end: ev.timeEnd ?? null }),
        start: ev.time?.start ?? null,
        current: isValidAt(ev.time, t),
      };
    })
    .sort((a, b) => (a.start ?? -Infinity) - (b.start ?? -Infinity));
}
