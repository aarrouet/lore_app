/**
 * Polities: a country is territory, members and rulership.
 *
 * Territory is read from the control layer (see territory.ts). This module holds the rest:
 * - **members**: the cultures, faiths, estates, organizations, species and people that belong
 *   to a polity, each with a dated standing ("primary", "state faith", "outlawed"...);
 * - **reigns**: who ruled, alone or together, with the ruler's title and how they came to power;
 * - **offices**: council seats and court positions (chancellor, grand vizier) and who held them;
 * - **subject links**: a polity under another one (vassal, tributary, personal union...).
 *
 * Every row is dated like a lasting relation: without dates of its own it holds while both
 * sides exist. Problems are warnings only.
 */
import { z } from "zod";
import { RangeSpansSchema } from "./dates.js";
import { type RelationHolding, relationRange } from "./relations.js";
import { type TimeRange, TimeRangeSchema, isValidAt } from "./time.js";

/** What kind of member an entry is, from its type. */
export const MEMBER_KINDS = [
  "culture",
  "faith",
  "estate",
  "organization",
  "species",
  "person",
  "other",
] as const;
export type MemberKind = (typeof MEMBER_KINDS)[number];

export const MEMBER_KIND_LABELS: Record<MemberKind, string> = {
  culture: "Cultures",
  faith: "Faiths",
  estate: "Estates and classes",
  organization: "Organizations",
  species: "Species",
  person: "People",
  other: "Other members",
};

/** Standings to start with, per kind of member. Any other word is allowed too. */
export const DEFAULT_STANDINGS: Record<MemberKind, readonly string[]> = {
  culture: ["primary", "accepted", "tolerated", "marginalised", "persecuted"],
  faith: ["state faith", "tolerated", "restricted", "banned"],
  estate: ["ruling", "privileged", "free", "unfree"],
  organization: ["chartered", "licensed", "tolerated", "outlawed"],
  species: ["citizens", "subjects", "protected", "excluded"],
  person: ["citizen", "subject", "noble", "resident foreigner", "exile", "slave"],
  other: ["member"],
};

/** Entry types that decide the kind of member, checked in this order. */
const KIND_TYPES: [MemberKind, string][] = [
  ["culture", "culture"],
  ["faith", "religion"],
  ["estate", "estate"],
  ["organization", "organization"],
  ["organization", "faction"],
  ["species", "species"],
  ["person", "person"],
];

export function memberKind(type: string, typeIsA: (type: string, ancestor: string) => boolean): MemberKind {
  return KIND_TYPES.find(([, t]) => typeIsA(type, t))?.[0] ?? "other";
}

/** How a ruler came to power. */
export const ACCESSIONS = [
  "inheritance",
  "election",
  "conquest",
  "appointment",
  "usurpation",
  "regency",
  "other",
] as const;
export type Accession = (typeof ACCESSIONS)[number];

/** How one polity stands under another. */
export const SUBJECT_KINDS = [
  "vassal",
  "tributary",
  "protectorate",
  "personal union",
  "colony",
  "puppet",
  "member of a confederation",
  "member of an empire",
] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

export const OBLIGATIONS = ["low", "normal", "high"] as const;
export type Obligation = (typeof OBLIGATIONS)[number];

const dated = {
  note: z.string().optional(),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
};

export const MembershipSchema = z.object({
  id: z.string().min(1),
  polity: z.string().min(1),
  member: z.string().min(1),
  standing: z.string().min(1),
  ...dated,
});
export type Membership = z.infer<typeof MembershipSchema>;

export const ReignSchema = z.object({
  id: z.string().min(1),
  polity: z.string().min(1),
  /** One ruler, or several at once (co-rulers, a council); a person, a dynasty or an organization. */
  rulers: z.array(z.string().min(1)).min(1),
  /** The ruler's title in this reign: King, Queen, Emperor, Doge... */
  title: z.string().optional(),
  how: z.enum(ACCESSIONS).optional(),
  ...dated,
});
export type Reign = z.infer<typeof ReignSchema>;

export const OfficeSchema = z.object({
  id: z.string().min(1),
  polity: z.string().min(1),
  /** The position: Chancellor, Grand Vizier, Court Mage. */
  office: z.string().min(1),
  holder: z.string().min(1),
  ...dated,
});
export type Office = z.infer<typeof OfficeSchema>;

export const SubjectLinkSchema = z.object({
  id: z.string().min(1),
  subject: z.string().min(1),
  overlord: z.string().min(1),
  kind: z.enum(SUBJECT_KINDS),
  obligation: z.enum(OBLIGATIONS).default("normal"),
  /** Tribute, troops, autonomy: free text. */
  terms: z.string().optional(),
  ...dated,
});
export type SubjectLink = z.infer<typeof SubjectLinkSchema>;

export const PolityDataSchema = z.object({
  memberships: z.array(MembershipSchema).default([]),
  reigns: z.array(ReignSchema).default([]),
  offices: z.array(OfficeSchema).default([]),
  subjects: z.array(SubjectLinkSchema).default([]),
});
export type PolityData = z.infer<typeof PolityDataSchema>;

/** When a membership, office or subject link holds: a lasting relation between both sides. */
export function linkRange(
  row: { valid?: TimeRange | undefined },
  a: TimeRange | null | undefined,
  b: TimeRange | null | undefined,
): RelationHolding {
  return relationRange(row.valid, a, b, "lasting");
}

/** When a reign holds: its own dates within the polity's life. Rulers may be long dead. */
export function reignRange(
  reign: Pick<Reign, "valid">,
  polity: TimeRange | null | undefined,
): RelationHolding {
  return relationRange(reign.valid, polity, null, "lasting");
}

const DAY = 86_400;

export interface PolityEntryInfo {
  type: string;
  title: string;
  time?: TimeRange | null;
}

export interface PolityIssue {
  code:
    | "unknown-entry"
    | "not-a-polity"
    | "outside-lifespan"
    | "reign-overlap"
    | "subject-cycle"
    | "not-on-territory";
  /** The row concerned: a membership, reign, office or subject link. */
  row: string;
  /** The polity the problem belongs to (for a subject link: the subject). */
  polity: string;
  message: string;
  at?: number;
}

/**
 * Problems with polity data. All are warnings:
 * - a "polity" side that is not a polity;
 * - typed dates outside the life of the polity, a ruler, a member or an office holder;
 * - two reigns of one polity at the same moment (co-rulers belong in one reign);
 * - a polity that ends up its own overlord through a chain of subject links;
 * - a culture or faith with a standing in a polity but no coverage on any place the polity
 *   controls during that time (`livesThere` answers that; undefined skips the check).
 */
export function checkPolities(
  data: PolityData,
  info: (id: string) => PolityEntryInfo | undefined,
  typeIsA: (type: string, ancestor: string) => boolean,
  livesThere?: (m: Membership, range: TimeRange) => boolean | undefined,
): PolityIssue[] {
  const issues: PolityIssue[] = [];
  const title = (id: string) => info(id)?.title ?? id;
  const isPolity = (id: string) => {
    const i = info(id);
    return !!i && typeIsA(i.type, "polity");
  };
  const outside = (
    row: string,
    polity: string,
    valid: TimeRange | undefined,
    who: string,
    what: string,
  ): void => {
    const life = info(who)?.time;
    if (!valid || !life) return;
    if (valid.start !== null && life.start !== null && valid.start < life.start)
      issues.push({
        code: "outside-lifespan",
        row,
        polity,
        at: valid.start,
        message: `${what} starts before ${title(who)} exists`,
      });
    else if (valid.end !== null && life.end !== null && valid.end > life.end)
      issues.push({
        code: "outside-lifespan",
        row,
        polity,
        at: life.end,
        message: `${what} ends after ${title(who)} ends`,
      });
  };
  const known = (row: string, polity: string, ids: string[]): boolean => {
    const gone = ids.find((id) => !info(id));
    if (gone) issues.push({ code: "unknown-entry", row, polity, message: `No entry "${gone}"` });
    return !gone;
  };
  const notPolity = (row: string, id: string, as: string) => {
    if (!isPolity(id))
      issues.push({
        code: "not-a-polity",
        row,
        polity: id,
        message: `${title(id)} is ${as} but not a polity`,
      });
  };

  for (const m of data.memberships) {
    if (!known(m.id, m.polity, [m.polity, m.member])) continue;
    // Groups have members too: a guild's masters, an order's knights.
    if (!typeIsA(info(m.polity)?.type ?? "", "group")) notPolity(m.id, m.polity, "given members");
    const what = `${title(m.member)} as ${m.standing} in ${title(m.polity)}`;
    outside(m.id, m.polity, m.valid, m.polity, what);
    outside(m.id, m.polity, m.valid, m.member, what);
    if (livesThere) {
      const range = linkRange(m, info(m.polity)?.time, info(m.member)?.time).range;
      if (livesThere(m, range) === false)
        issues.push({
          code: "not-on-territory",
          row: m.id,
          polity: m.polity,
          message: `${title(m.member)} has a standing in ${title(m.polity)} but covers none of its places then`,
        });
    }
  }
  for (const r of data.reigns) {
    if (!known(r.id, r.polity, [r.polity, ...r.rulers])) continue;
    notPolity(r.id, r.polity, "given rulers");
    for (const who of [r.polity, ...r.rulers])
      outside(r.id, r.polity, r.valid, who, `The reign of ${r.rulers.map(title).join(" and ")}`);
  }
  for (const o of data.offices) {
    if (!known(o.id, o.polity, [o.polity, o.holder])) continue;
    for (const who of [o.polity, o.holder])
      outside(o.id, o.polity, o.valid, who, `${title(o.holder)} as ${o.office}`);
  }
  for (const s of data.subjects) {
    if (!known(s.id, s.subject, [s.subject, s.overlord])) continue;
    notPolity(s.id, s.subject, `a ${s.kind}`);
    notPolity(s.id, s.overlord, "an overlord");
    const what = `${title(s.subject)} as ${s.kind} of ${title(s.overlord)}`;
    outside(s.id, s.subject, s.valid, s.subject, what);
    outside(s.id, s.subject, s.valid, s.overlord, what);
  }

  // Reigns of one polity that overlap.
  const byPolity = new Map<string, Reign[]>();
  for (const r of data.reigns) byPolity.set(r.polity, [...(byPolity.get(r.polity) ?? []), r]);
  for (const [polity, reigns] of byPolity) {
    const life = info(polity)?.time;
    const ranged = reigns
      .map((r) => ({ r, range: reignRange(r, life).range }))
      .sort((a, b) => (a.range.start ?? -Infinity) - (b.range.start ?? -Infinity));
    for (let i = 1; i < ranged.length; i++) {
      const prev = ranged[i - 1] as (typeof ranged)[number];
      const cur = ranged[i] as (typeof ranged)[number];
      const start = cur.range.start ?? -Infinity;
      // A handover inside the day (or year) typed as the end is not an overlap: "1515..1547"
      // then "1547..1559" hands over during 1547.
      const endUnit = prev.r.spans?.end ? prev.r.spans.end.end - prev.r.spans.end.start : 0;
      if (prev.range.end === null || prev.range.end - start > Math.max(endUnit, DAY)) {
        issues.push({
          code: "reign-overlap",
          row: cur.r.id,
          polity,
          ...(cur.range.start !== null ? { at: cur.range.start } : {}),
          message: `${title(polity)}: the reigns of ${prev.r.rulers.map(title).join(" and ")} and ${cur.r.rulers
            .map(title)
            .join(" and ")} overlap. Co-rulers belong in one reign.`,
        });
      }
    }
  }

  // A polity above itself: follow overlords at each moment a link starts.
  const linkRanges = data.subjects
    .filter((s) => info(s.subject) && info(s.overlord))
    .map((s) => ({ s, range: linkRange(s, info(s.subject)?.time, info(s.overlord)?.time).range }));
  const reported = new Set<string>();
  for (const { s, range } of linkRanges) {
    const t = range.start ?? Number.MIN_SAFE_INTEGER;
    const live = linkRanges.filter((x) => isValidAt(x.range, t)).map((x) => x.s);
    const seen = new Set<string>([s.subject]);
    let frontier = [s.overlord];
    while (frontier.length) {
      if (frontier.includes(s.subject)) {
        if (!reported.has(s.subject)) {
          reported.add(s.subject);
          issues.push({
            code: "subject-cycle",
            row: s.id,
            polity: s.subject,
            ...(range.start !== null ? { at: range.start } : {}),
            message: `${title(s.subject)} ends up under itself through its overlords`,
          });
        }
        break;
      }
      const next: string[] = [];
      for (const p of frontier) {
        if (seen.has(p)) continue;
        seen.add(p);
        next.push(...live.filter((x) => x.subject === p).map((x) => x.overlord));
      }
      frontier = next;
    }
  }
  return issues;
}
