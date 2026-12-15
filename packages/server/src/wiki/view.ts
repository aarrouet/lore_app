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
  openFields,
  rangeToText,
  transitionRole,
} from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import { type PersonViewOptions, lifeText, personView } from "./person.js";
import { territoryView } from "./territory.js";
import { polityView } from "./polity.js";
import { blocksView } from "./blocks.js";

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

export function entryView(w: WorldDb, id: string, t: number, opts: PersonViewOptions = {}) {
  const e = w.getEntry(id);
  const fmt = makeFormatter(w);
  const types = new Map(w.types().map((ty) => [ty.id, ty]));
  const typeOf = (eid: string) =>
    (w.db.prepare("SELECT type FROM entries WHERE id = ?").get(eid) as { type: string } | undefined)?.type ??
    "note";
  const ref = (eid: string): Ref => ({ id: eid, name: w.nameAt(eid, t), type: typeOf(eid) });
  const isPlace = w.typeIsA(e.type, "place");
  const isEvent = w.typeIsA(e.type, "event");
  /** Religion families, religions and faiths: their branches show like a place's children. */
  const isFaith = w.typeIsA(e.type, "religion");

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
  // A nature or calling's own fields show once the entry picks it (or has a value already).
  const held = w.blocks.held(id);
  const blockNames = new Map(w.blocks.blocks().map((b) => [b.id, b.name]));
  const fields = openFields(w.fieldsFor(e.type), held)
    .concat(
      w
        .fieldsFor(e.type)
        .filter(
          (d) => d.when?.length && !d.when.some((b) => held.has(b)) && values.some((v) => v.field === d.key),
        ),
    )
    .map((def) => {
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
        /** The nature or calling this field belongs to (Undead, Clergy), when it has one. */
        section: def.when?.length ? def.when.map((b) => blockNames.get(b) ?? b).join(" or ") : null,
        current: latest ? { ...display(latest.value), time: fmt.range(latest.spans) } : null,
        history,
      };
    });

  // When a relation holds depends on its kind: permanent kinds (child of, born in) never end
  // on their own, lasting ones (friend of, ruler of) end with the first of their two entries.
  // See relationRange in @lore/core.
  const spanOf = (json: string | null) => (json ? (JSON.parse(json) as DateSpan) : null);
  const all = w.allRelations(id).map((r) => {
    const outgoing = r.from_id === id;
    const other = outgoing ? r.to_id : r.from_id;
    const held = w.holding(r);
    const pick = (source: string | null, which: "start" | "end") =>
      source === "relation"
        ? spanOf(which === "start" ? r.start_span : r.end_span)
        : source === "from"
          ? spanOf(which === "start" ? r.from_start_span : r.from_end_span)
          : source === "to"
            ? spanOf(which === "start" ? r.to_start_span : r.to_end_span)
            : null;
    const spans: RangeSpans = { start: pick(held.startSource, "start"), end: pick(held.endSource, "end") };
    return {
      id: r.id,
      kind: r.kind,
      category: r.category,
      label: outgoing || r.symmetric ? r.forward : r.reverse,
      other: ref(other),
      /** The other entry no longer (or not yet) exists, though the relation holds: shown dimmed. */
      otherExists: w.existsAt(other, t),
      role: r.role,
      note: r.note,
      time: fmt.range(spans),
      /** The other entry's own dates: for "took part in", when the event happened. */
      otherTime: fmt.range(
        outgoing
          ? { start: spanOf(r.to_start_span), end: spanOf(r.to_end_span) }
          : { start: spanOf(r.from_start_span), end: spanOf(r.from_end_span) },
      ),
      current: isValidAt(held.range, t),
      start: held.range.start,
    };
  });
  const isParticipation = (r: { kind: string }) => r.kind === "participated_in";
  const allRelations = all.filter((r) => !isParticipation(r));
  const relations = allRelations.filter((r) => r.current);
  /** Events a character or group took part in, or the participants of an event; always all of them. */
  const participation = all
    .filter(isParticipation)
    .map((r) => ({ ...r, time: r.otherTime }))
    .sort((a, b) => (a.start ?? -Infinity) - (b.start ?? -Infinity));

  const detail = isEvent ? w.eventDetail(id) : undefined;
  const linkIds = extractMentions(e.body);
  const titles = w.titles(linkIds);
  const startKind = e.startKind ?? "date";
  const endKind = e.endKind ?? (e.time?.end != null ? "date" : "still");
  const dated = (rows: { id: string; time_start_span: string | null; time_end_span: string | null }[]) =>
    rows.map((r) => ({
      ...ref(r.id),
      date: fmt.range({
        start: r.time_start_span ? (JSON.parse(r.time_start_span) as DateSpan) : null,
        end: r.time_end_span ? (JSON.parse(r.time_end_span) as DateSpan) : null,
      }),
    }));

  // Transitions: how this entry began and ended, and what it lost or gained on the way.
  // Entries in a transition are named as they were at that date.
  const transitions = w.transitions(id).map((tr) => {
    const m = tr.valid.start as number;
    const side = (xs: { entry: string; note?: string }[], when: number) =>
      xs.map((x) => ({ ...ref(x.entry), name: w.nameAt(x.entry, when), note: x.note ?? null }));
    return {
      id: tr.id,
      kind: tr.kind,
      role: transitionRole(tr, id)!,
      date: tr.span ? fmt.span(tr.span) : null,
      dateText: tr.span ? fmt.text({ start: tr.span, end: tr.span }) : "",
      before: side(tr.before, m - 1),
      after: side(tr.after, m),
      event: tr.event ? { ...ref(tr.event), name: w.nameAt(tr.event, m) } : null,
      note: tr.note ?? null,
    };
  });
  const lineage = w.lineage(id);
  const datedRefs = (ids: string[]) =>
    ids.map((x) => {
      const other = w.getEntry(x);
      return {
        ...ref(x),
        date: fmt.range({ start: other.timeStart ?? null, end: other.timeEnd ?? null }),
      };
    });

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
      time: lifeText(fmt, e.timeStart, e.timeEnd, startKind, endKind),
      startKind,
      endKind,
      updatedAt: e.updatedAt,
    },
    existsAtT: isValidAt(e.time as TimeRange | undefined, t),
    breadcrumb: w.breadcrumbAt(id, t).map(ref),
    fields,
    relations,
    allRelations,
    participation,
    children: isPlace || isFaith ? w.childrenAt(id, t).map((c) => ref(c.id)) : [],
    isFaith,
    events: isPlace ? dated(w.eventsInside(id)) : [],
    location: detail?.location ? ref(detail.location) : null,
    parentEvent: detail?.parentEvent ? ref(detail.parentEvent) : null,
    subEvents: isEvent ? dated(w.subEvents(id)) : [],
    origin: transitions.find((x) => x.role === "origin") ?? null,
    fate: transitions.find((x) => x.role === "fate") ?? null,
    /** Territory or members lost to breakaways, or gained by absorbing others. */
    changes: transitions.filter((x) => x.role === "lost" || x.role === "gained"),
    lineage: { predecessors: datedRefs(lineage.predecessors), successors: datedRefs(lineage.successors) },
    backlinks: w.backlinks(id).map((b) => ref(b.id)),
    /** What covers this place, or which places this entry covers. */
    territory: territoryView(w, id, t, ref, fmt),
    /** Rulers, members, offices and subjects of a polity; reigns and standings of anyone. */
    polity: polityView(w, id, t, ref, fmt),
    /** Slots and dated picks: ethos, traditions, tenets, doctrines, laws, traits. */
    blocks: blocksView(w, id, t, ref, fmt),
    /** Family, partners, bonds and roles, for people only. */
    person: w.isPerson(id) ? personView(w, id, t, opts) : null,
    links: Object.fromEntries(
      linkIds.map((lid) => [
        lid,
        titles.has(lid) ? { name: w.nameAt(lid, t), exists: true } : { name: lid, exists: false },
      ]),
    ),
  };
}

export type EntryView = ReturnType<typeof entryView>;
