/**
 * Everything the wiki page of one entry shows, computed for the time cursor t.
 */
import {
  type DateSpan,
  type FieldValue,
  type RangeSpans,
  type TimeRange,
  extractMentions,
  formatSpan,
  isValidAt,
  rangeToText,
} from "@lore/core";
import type { WorldDb } from "../db/world-db.js";

export interface Ref {
  id: string;
  name: string;
  type: string;
}

export function makeFormatter(w: WorldDb) {
  const ctx = w.dateContext();
  const one = (s: DateSpan) => formatSpan(s, ctx, { yearStyle: "bc-ad" });
  return {
    span: one,
    /** "356 BC – 323 BC", "from 1707", "until 476", or one date. */
    range(spans: RangeSpans | undefined | null): string | null {
      if (!spans || (!spans.start && !spans.end)) return null;
      const { start, end } = spans;
      if (start && end && start.start === end.start && start.end === end.end) return one(start);
      if (start && end) return `${one(start)} – ${one(end)}`;
      return start ? `from ${one(start)}` : `until ${one(end as DateSpan)}`;
    },
    text: (spans: RangeSpans | undefined | null) => (spans ? rangeToText(spans.start, spans.end, ctx) : ""),
  };
}

export function entryView(w: WorldDb, id: string, t: number) {
  const e = w.getEntry(id);
  const fmt = makeFormatter(w);
  const types = new Map(w.types().map((ty) => [ty.id, ty]));
  const typeOf = (eid: string) =>
    (w.db.prepare("SELECT type FROM entries WHERE id = ?").get(eid) as { type: string } | undefined)?.type ??
    "note";
  const ref = (eid: string): Ref => ({ id: eid, name: w.nameAt(eid, t), type: typeOf(eid) });
  const isPlace = w.typeIsA(e.type, "place");
  const isEvent = w.typeIsA(e.type, "event");

  /** Linked entries are named as they were at `when` (the cursor, or the start of a past value). */
  const display = (v: FieldValue, when = t): { text: string; ref?: Ref } => {
    if (typeof v === "object") {
      return w.exists(v.entry)
        ? { text: w.nameAt(v.entry, when), ref: { ...ref(v.entry), name: w.nameAt(v.entry, when) } }
        : { text: v.entry };
    }
    if (typeof v === "number") return { text: v.toLocaleString("en") };
    return { text: v };
  };

  const values = w.fieldValues(id);
  const fields = w.fieldsFor(e.type).map((def) => {
    const own = values.filter((v) => v.field === def.key);
    const history = own.map((v) => ({
      ...display(v.value, v.valid?.start ?? t),
      time: fmt.range(v.spans),
      current: isValidAt(v.valid, t),
    }));
    const valid = own.filter((v) => isValidAt(v.valid, t));
    const latest = valid.sort((a, b) => (b.valid?.start ?? -Infinity) - (a.valid?.start ?? -Infinity))[0];
    return {
      key: def.key,
      label: def.label,
      kind: def.kind,
      timeVarying: def.timeVarying,
      current: latest ? { ...display(latest.value), time: fmt.range(latest.spans) } : null,
      history,
    };
  });

  // A relation only holds while both ends exist: a king stops ruling when he dies even if
  // no end date was typed. If the dates do not overlap at all (a posthumous adoption, say),
  // the relation keeps its own dates.
  const all = w.allRelations(id).map((r) => {
    const outgoing = r.from_id === id;
    const other = outgoing ? r.to_id : r.from_id;
    const starts = [
      { at: r.valid_start, span: r.start_span },
      { at: r.from_start, span: r.from_start_span },
      { at: r.to_start, span: r.to_start_span },
    ].filter((x) => x.at !== null) as { at: number; span: string | null }[];
    const ends = [
      { at: r.valid_end, span: r.end_span },
      { at: r.from_end, span: r.from_end_span },
      { at: r.to_end, span: r.to_end_span },
    ].filter((x) => x.at !== null) as { at: number; span: string | null }[];
    const latestStart = starts.sort((a, b) => b.at - a.at)[0];
    const earliestEnd = ends.sort((a, b) => a.at - b.at)[0];
    const clipped = !latestStart || !earliestEnd || latestStart.at < earliestEnd.at;
    const valid: TimeRange = clipped
      ? { start: latestStart?.at ?? null, end: earliestEnd?.at ?? null }
      : { start: r.valid_start, end: r.valid_end };
    const spanOf = (json: string | null) => (json ? (JSON.parse(json) as DateSpan) : null);
    const spans: RangeSpans = clipped
      ? { start: spanOf(latestStart?.span ?? null), end: spanOf(earliestEnd?.span ?? null) }
      : { start: spanOf(r.start_span), end: spanOf(r.end_span) };
    return {
      id: r.id,
      kind: r.kind,
      category: r.category,
      label: outgoing || r.symmetric ? r.forward : r.reverse,
      other: ref(other),
      role: r.role,
      note: r.note,
      time: fmt.range(spans),
      current: isValidAt(valid, t),
      start: valid.start,
    };
  });
  const isParticipation = (r: { kind: string }) => r.kind === "participated_in";
  const allRelations = all.filter((r) => !isParticipation(r));
  const relations = allRelations.filter((r) => r.current);
  /** Events a character or group took part in, or the participants of an event; always all of them. */
  const participation = all
    .filter(isParticipation)
    .sort((a, b) => (a.start ?? -Infinity) - (b.start ?? -Infinity));

  const detail = isEvent ? w.eventDetail(id) : undefined;
  const linkIds = extractMentions(e.body);
  const titles = w.titles(linkIds);
  const timeSpans: RangeSpans | null =
    e.timeStart || e.timeEnd ? { start: e.timeStart ?? null, end: e.timeEnd ?? null } : null;
  const dated = (rows: { id: string; time_start_span: string | null; time_end_span: string | null }[]) =>
    rows.map((r) => ({
      ...ref(r.id),
      date: fmt.range({
        start: r.time_start_span ? (JSON.parse(r.time_start_span) as DateSpan) : null,
        end: r.time_end_span ? (JSON.parse(r.time_end_span) as DateSpan) : null,
      }),
    }));

  return {
    entry: {
      id: e.id,
      type: e.type,
      typeName: types.get(e.type)?.name ?? e.type,
      title: e.title,
      name: w.nameAt(id, t),
      summary: e.summary,
      body: e.body ?? null,
      importance: e.importance,
      status: e.status,
      tags: e.tags,
      aliases: e.aliases.map((a) => ({ name: a.name, time: fmt.range(a.spans) })),
      time: fmt.range(timeSpans),
      updatedAt: e.updatedAt,
    },
    existsAtT: isValidAt(e.time as TimeRange | undefined, t),
    breadcrumb: w.breadcrumbAt(id, t).map(ref),
    fields,
    relations,
    allRelations,
    participation,
    children: isPlace ? w.childrenAt(id, t).map((c) => ref(c.id)) : [],
    events: isPlace ? dated(w.eventsInside(id)) : [],
    location: detail?.location ? ref(detail.location) : null,
    parentEvent: detail?.parentEvent ? ref(detail.parentEvent) : null,
    subEvents: isEvent ? dated(w.subEvents(id)) : [],
    backlinks: w.backlinks(id).map((b) => ref(b.id)),
    links: Object.fromEntries(
      linkIds.map((lid) => [
        lid,
        titles.has(lid) ? { name: w.nameAt(lid, t), exists: true } : { name: lid, exists: false },
      ]),
    ),
  };
}

export type EntryView = ReturnType<typeof entryView>;
