/**
 * The polity part of an entry's page at the time cursor t. On a polity: who rules it and how
 * they came to power, its offices, its members with their standing, its overlords and
 * subjects, the land it holds through subjects or has lost, and its factions. On any other
 * entry: the reigns, offices and standings it holds in polities.
 */
import {
  DEFAULT_RANKS,
  DEFAULT_STANDINGS,
  GROUP_STANDINGS,
  type MemberKind,
  MEMBER_KIND_LABELS,
  MEMBER_KINDS,
  type Membership,
  type Office,
  type RangeSpans,
  type Reign,
  type SubjectLink,
  coverageRange,
  isValidAt,
  linkRange,
  memberKind,
  reignRange,
} from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import type { Ref } from "./view.js";

type Formatter = {
  range: (spans: RangeSpans | undefined | null) => string | null;
  text: (spans: RangeSpans | undefined | null) => string;
};

export function polityView(w: WorldDb, id: string, t: number, ref: (id: string) => Ref, fmt: Formatter) {
  const entry = w.getEntry(id);
  const isPolity = w.typeIsA(entry.type, "polity");
  const life = (eid: string) => w.entryInfo(eid)?.time;
  const dates = (x: { spans?: RangeSpans | undefined }) => ({
    time: fmt.range(x.spans),
    timeText: fmt.text(x.spans),
  });

  const reignView = (r: Reign) => ({
    id: r.id,
    polity: ref(r.polity),
    rulers: r.rulers.map(ref),
    title: r.title ?? null,
    how: r.how ?? null,
    note: r.note ?? null,
    ...dates(r),
    current: isValidAt(reignRange(r, life(r.polity)).range, t),
  });
  const officeView = (o: Office) => ({
    id: o.id,
    polity: ref(o.polity),
    office: o.office,
    holder: ref(o.holder),
    note: o.note ?? null,
    ...dates(o),
    current: isValidAt(linkRange(o, life(o.polity), life(o.holder)).range, t),
  });
  const memberView = (m: Membership) => {
    const info = w.entryInfo(m.member);
    const kind = info ? memberKind(info.type, (_t, a) => w.entryIsA(m.member, a)) : "other";
    return {
      id: m.id,
      polity: ref(m.polity),
      member: ref(m.member),
      kind,
      standing: m.standing,
      note: m.note ?? null,
      ...dates(m),
      current: isValidAt(linkRange(m, life(m.polity), life(m.member)).range, t),
    };
  };
  const subjectView = (s: SubjectLink) => ({
    id: s.id,
    subject: ref(s.subject),
    overlord: ref(s.overlord),
    kind: s.kind,
    obligation: s.obligation,
    terms: s.terms ?? null,
    note: s.note ?? null,
    ...dates(s),
    current: isValidAt(linkRange(s, life(s.subject), life(s.overlord)).range, t),
  });

  const issues = w.polity.issues(id).map((i) => ({ code: i.code, message: i.message, row: i.row }));
  // What this entry holds in polities, whatever it is.
  const ruled = w.polity
    .reignsOfRuler(id)
    .filter((r) => r.polity !== id)
    .map(reignView);
  const officesHeld = w.polity.offices("WHERE holder_id = ?", [id]).map(officeView);
  const standings = w.polity.memberships("WHERE member_id = ?", [id]).map(memberView);
  if (!isPolity) {
    // A group's members by kind (its people first), and its offices; ranks come from its kind.
    const isGroup = w.typeIsA(entry.type, "group");
    if (!isGroup) return { isPolity, ruled, officesHeld, standings, issues, polity: null, group: null };
    const kind = w.blocks
      .picks("WHERE entry_id = ? AND slot = 'group-kind'", [id])
      .find((p) => isValidAt(p.valid, t))?.block;
    const ranks = [...(kind ? (DEFAULT_RANKS[kind] ?? []) : [])];
    const groupMembers = w.polity.memberships("WHERE polity_id = ?", [id]).map(memberView);
    const order: MemberKind[] = ["person", ...MEMBER_KINDS.filter((k) => k !== "person")];
    return {
      isPolity,
      ruled,
      officesHeld,
      standings,
      issues,
      polity: null,
      group: {
        ranks,
        offices: w.polity.offices("WHERE polity_id = ?", [id]).map(officeView),
        members: order
          .map((k) => ({
            kind: k,
            label: k === "person" ? "People" : MEMBER_KIND_LABELS[k],
            suggestions: k === "person" ? [...ranks, ...GROUP_STANDINGS] : ["member", "chapter", "affiliate"],
            members: groupMembers.filter((m) => m.kind === k).map((m) => ({ ...m, presence: [] })),
          }))
          .filter((g) => g.members.length),
      },
    };
  }

  const reigns = w.polity.reigns("WHERE polity_id = ?", [id]).map(reignView);
  const offices = w.polity.offices("WHERE polity_id = ?", [id]).map(officeView);
  const members = w.polity.memberships("WHERE polity_id = ?", [id]).map(memberView);
  const subjects = w.polity.subjects("WHERE overlord_id = ?", [id]).map(subjectView);
  const overlords = w.polity.subjects("WHERE subject_id = ?", [id]).map(subjectView);

  // Where each culture or faith member lives on the polity's territory at t.
  const controlled = w.territory
    .coverages("WHERE holder_id = ? AND layer = 'control'", [id])
    .filter((c) => isValidAt(coverageRange(c, life(c.place), life(c.holder)).range, t))
    .map((c) => c.place);
  const presence = (member: string) => {
    if (!controlled.length) return [];
    return w.territory
      .coverages("WHERE holder_id = ?", [member])
      .filter((c) => isValidAt(coverageRange(c, life(c.place), life(c.holder)).range, t))
      .filter((c) =>
        controlled.some(
          (p) =>
            p === c.place || w.breadcrumbAt(c.place, t).includes(p) || w.breadcrumbAt(p, t).includes(c.place),
        ),
      )
      .map((c) => ({ place: ref(c.place), strength: c.strength, share: c.share ?? null }));
  };

  // Land held through subjects at t: their direct control, at any depth.
  const through: { place: Ref; via: Ref }[] = [];
  const seen = new Set<string>([id]);
  let frontier = subjects.filter((s) => s.current).map((s) => s.subject.id);
  while (frontier.length) {
    const next: string[] = [];
    for (const p of frontier) {
      if (seen.has(p)) continue;
      seen.add(p);
      for (const c of w.territory.coverages(
        "WHERE holder_id = ? AND layer = 'control' AND strength = 'direct'",
        [p],
      ))
        if (isValidAt(coverageRange(c, life(c.place), life(c.holder)).range, t))
          through.push({ place: ref(c.place), via: ref(p) });
      next.push(
        ...w.polity
          .subjects("WHERE overlord_id = ?", [p])
          .filter((s) => isValidAt(linkRange(s, life(s.subject), life(s.overlord)).range, t))
          .map((s) => s.subject),
      );
    }
    frontier = next;
  }

  // Places held before t and not any more.
  const lostMap = new Map<string, { place: Ref; until: string | null }>();
  const heldNow = new Set(controlled);
  for (const c of w.territory.coverages("WHERE holder_id = ? AND layer = 'control'", [id])) {
    const r = coverageRange(c, life(c.place), life(c.holder)).range;
    if (r.end === null || r.end > t || heldNow.has(c.place)) continue;
    lostMap.set(c.place, { place: ref(c.place), until: fmt.range(c.spans) });
  }

  const factions = (
    w.db
      .prepare(
        "SELECT DISTINCT entry_id FROM field_values WHERE field = 'within' AND value = ? ORDER BY entry_id",
      )
      .all(JSON.stringify({ entry: id })) as { entry_id: string }[]
  ).map((f) => {
    const e = w.getEntry(f.entry_id);
    return {
      ...ref(f.entry_id),
      current: isValidAt(e.time, t),
      time: fmt.range({ start: e.timeStart ?? null, end: e.timeEnd ?? null }),
    };
  });

  const byKind = MEMBER_KINDS.map((kind) => ({
    kind,
    label: MEMBER_KIND_LABELS[kind],
    suggestions: [...DEFAULT_STANDINGS[kind]],
    members: members
      .filter((m) => m.kind === kind)
      .map((m) => ({
        ...m,
        presence: m.current && (kind === "culture" || kind === "faith") ? presence(m.member.id) : [],
      })),
  })).filter((g) => g.members.length);

  return {
    isPolity,
    ruled,
    officesHeld,
    standings,
    issues,
    polity: {
      reign: reigns.find((r) => r.current) ?? null,
      reigns,
      offices,
      members: byKind,
      overlords,
      subjects,
      throughSubjects: through,
      lost: [...lostMap.values()],
      factions,
    },
    group: null,
  };
}

export type PolityView = ReturnType<typeof polityView>;
