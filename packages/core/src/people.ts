/**
 * People and how they relate to each other.
 *
 * Two people who know each other share one bond. A bond holds independent layers, each with its
 * own timeline: the attitude each has toward the other (one per direction), the sentiments each
 * feels (one set per direction), an informal line (friend, then lover, then enemy) and the
 * periods they live together. Family and partners are their own links:
 *
 * - a parentage links a child to one parent, with a kind (biological, adoptive...), a
 *   legitimacy that can change over time and an optional separation (abandoned, lost...);
 * - a partnership links two partners, with forms over time (betrothed, then married);
 * - a role link gives each side a different role (doctor and patient).
 *
 * Siblings, grandparents, cousins, in-laws and step-relatives are never stored: see kinship.ts.
 *
 * Anything that changes inside a link is a list of phases: a phase starts at `at` (null = when
 * the link starts) and lasts until the next phase of the same list begins.
 */
import { z } from "zod";
import { DateSpanSchema, RangeSpansSchema } from "./dates.js";
import { TimeRangeSchema } from "./time.js";

/* ------------------------------ catalog ------------------------------ */

export const GENDERS = ["Male", "Female", "Neutral", "Other", "Unknown"] as const;
export type Gender = (typeof GENDERS)[number];

export const FATES = [
  "Alive",
  "Missing",
  "Presumed dead",
  "Dead",
  "Undead",
  "Ascended",
  "Imprisoned",
] as const;
export const DEATH_CAUSES = [
  "Natural",
  "Illness",
  "Killed",
  "Executed",
  "Accident",
  "Suicide",
  "Sacrificed",
  "Unknown",
  "Other",
] as const;

/** Attitude scale, from extremely negative (-2) to extremely positive (2). */
export const ATTITUDES = [2, 1, 0, -1, -2] as const;
export type Attitude = (typeof ATTITUDES)[number];
export const ATTITUDE_LABELS: Record<Attitude, string> = {
  2: "extremely positive",
  1: "positive",
  0: "neutral",
  [-1]: "negative",
  [-2]: "extremely negative",
} as Record<Attitude, string>;
export const AttitudeSchema = z.union([
  z.literal(2),
  z.literal(1),
  z.literal(0),
  z.literal(-1),
  z.literal(-2),
]);

/** Sentiment labels every world starts with, by group. A world can add its own. */
export const DEFAULT_SENTIMENTS: readonly { group: string; labels: readonly string[] }[] = [
  { group: "Love and attraction", labels: ["in love with", "infatuated with", "desires", "devoted to"] },
  { group: "Esteem", labels: ["worships", "admires", "respects", "idolizes", "trusts"] },
  {
    group: "Hostility",
    labels: ["hates", "despises", "resents", "fears", "distrusts", "envies", "jealous of"],
  },
  {
    group: "Care",
    labels: ["protective of", "feels responsible for", "pities", "feels indebted to", "feels guilty toward"],
  },
  {
    group: "Family-like roles",
    labels: [
      "father figure to",
      "mother figure to",
      "parent figure to",
      "child figure to",
      "sibling figure to",
      "mentor figure to",
    ],
  },
];
export const DEFAULT_SENTIMENT_LABELS: readonly string[] = DEFAULT_SENTIMENTS.flatMap((g) => g.labels);

/** Informal labels. Several can hold in one phase (friends and rivals). */
export const INFORMAL_LABELS = [
  "acquaintance",
  "friend",
  "close friend",
  "best friend",
  "companion",
  "comrade",
  "confidant",
  "love interest",
  "courting",
  "lover",
  "rival",
  "enemy",
  "nemesis",
  "neighbour",
] as const;
export type InformalLabel = (typeof INFORMAL_LABELS)[number];

export const PARENT_KINDS = ["biological", "adoptive", "raised_by", "guardian", "step", "created"] as const;
export type ParentKind = (typeof PARENT_KINDS)[number];
export const PARENT_KIND_LABELS: Record<ParentKind, string> = {
  biological: "biological",
  adoptive: "adoptive",
  raised_by: "raised by",
  guardian: "guardian",
  step: "step",
  created: "created",
};
/** Kinds that hold from birth and never end. The others have their own dates. */
export const BIRTH_PARENT_KINDS: readonly ParentKind[] = ["biological", "created"];
/** Kinds that make blood or legal kin (grandparents, cousins...). */
export const KIN_PARENT_KINDS: readonly ParentKind[] = ["biological", "adoptive", "created"];

export const LEGITIMACY = ["legitimate", "illegitimate", "legitimized", "unknown"] as const;
export type Legitimacy = (typeof LEGITIMACY)[number];

export const SEPARATIONS = [
  "abandoned",
  "lost",
  "orphaned",
  "given up",
  "taken",
  "sold",
  "rejected",
  "disowned",
] as const;

/**
 * What is true and what people believe. "known": true and public. "secret": true but hidden.
 * "believed": what people believe, but false. "rumoured": said, neither confirmed nor denied.
 */
export const KNOWLEDGE = ["known", "secret", "believed", "rumoured"] as const;
export type Knowledge = (typeof KNOWLEDGE)[number];
/** Which links count for derived relatives: the truth, or what the world believes. */
export type FamilyView = "truth" | "public";
export function countsIn(view: FamilyView, k: Knowledge): boolean {
  return view === "truth" ? k === "known" || k === "secret" : k === "known" || k === "believed";
}

export const PARTNER_FORMS = [
  "betrothed",
  "married",
  "common_law",
  "consort",
  "concubine",
  "morganatic",
  "secret_marriage",
  "separated",
  "other",
] as const;
export type PartnerForm = (typeof PARTNER_FORMS)[number];
export const PARTNER_FORM_LABELS: Record<PartnerForm, string> = {
  betrothed: "betrothed",
  married: "married",
  common_law: "common-law partners",
  consort: "consort",
  concubine: "concubine",
  morganatic: "morganatic marriage",
  secret_marriage: "secret marriage",
  separated: "separated",
  other: "partners",
};
export const PARTNER_ARRANGEMENTS = ["love match", "arranged", "political alliance", "forced"] as const;
export const PARTNER_END_REASONS = ["death", "divorce", "annulment", "abandonment", "unknown"] as const;
export type PartnerEndReason = (typeof PARTNER_END_REASONS)[number];

export interface RoleKind {
  id: string;
  /** What the holder is to the other, and what the other is to the holder. */
  forward: string;
  reverse: string;
  group: "professional" | "care" | "family-like" | "bound" | "identity" | "knowledge" | "situation";
  symmetric: boolean;
}
const role = (
  id: string,
  forward: string,
  reverse: string,
  group: RoleKind["group"],
  symmetric = false,
): RoleKind => ({ id, forward, reverse, group, symmetric });

/** Role pairs. Both people's pages show the link, each with its own word. */
export const ROLE_KINDS: readonly RoleKind[] = [
  role("doctor", "doctor of", "patient of", "professional"),
  role("teacher", "teacher of", "student of", "professional"),
  role("mentor", "mentor of", "protégé of", "professional"),
  role("master", "master of", "apprentice of", "professional"),
  role("priest", "priest of", "follower of", "professional"),
  role("employer", "employer of", "employee of", "professional"),
  role("lord", "lord of", "vassal of", "professional"),
  role("commander", "commander of", "subordinate of", "professional"),
  role("bodyguard", "bodyguard of", "protected by", "professional"),
  role("advisor", "advisor to", "advised by", "professional"),
  role("patron", "patron of", "client of", "professional"),
  role("knight", "knight served by", "squire of", "professional"),
  role("handler", "handler of", "agent of", "professional"),
  role("lawyer", "lawyer of", "client of", "professional"),
  role("guardian", "guardian of", "ward of", "care"),
  role("wet_nurse", "wet nurse of", "nursed by", "care"),
  role("godparent", "godparent of", "godchild of", "family-like"),
  role("sworn_sibling", "sworn sibling of", "sworn sibling of", "family-like", true),
  role("milk_sibling", "milk sibling of", "milk sibling of", "family-like", true),
  role("heir", "designated heir of", "names as heir", "family-like"),
  role("namesake", "named after", "namesake given to", "family-like"),
  role("jailer", "jailer of", "prisoner of", "bound"),
  role("hostage", "holds as hostage", "hostage of", "bound"),
  role("owner", "owner of", "slave of", "bound"),
  role("creditor", "creditor of", "debtor of", "bound"),
  role("oath", "bound by oath to", "bound by oath to", "bound", true),
  role("familiar", "bonded to familiar", "familiar of", "bound"),
  role("reincarnation", "reincarnation of", "reincarnated as", "identity"),
  role("avatar", "avatar of", "takes form as", "identity"),
  role("possession", "possesses", "possessed by", "identity"),
  role("same_person", "same person as", "same person as", "identity", true),
  role("disguise", "disguised as", "impersonated by", "identity"),
  role("knows_secret", "knows the secret of", "secret known by", "knowledge"),
  role("knows_identity", "knows the true identity of", "true identity known by", "knowledge"),
  role("colleague", "colleague of", "colleague of", "situation", true),
  role("classmate", "classmate of", "classmate of", "situation", true),
  role("cellmate", "cellmate of", "cellmate of", "situation", true),
  role("roommate", "roommate of", "roommate of", "situation", true),
  role("crewmate", "crewmate of", "crewmate of", "situation", true),
  role("fellow_soldier", "fellow soldier of", "fellow soldier of", "situation", true),
  role("business_partner", "business partner of", "business partner of", "situation", true),
  role("co_conspirator", "co-conspirator of", "co-conspirator of", "situation", true),
];
export const ROLE_KIND_IDS = ROLE_KINDS.map((k) => k.id);
export const roleKind = (id: string): RoleKind | undefined => ROLE_KINDS.find((k) => k.id === id);

/** Old generic relation kinds between two people, and what they become. */
export const PERSON_RELATION_KINDS = [
  "parent_of",
  "sibling_of",
  "spouse_of",
  "lover_of",
  "friend_of",
  "rival_of",
  "enemy_of",
  "mentor_of",
] as const;

/** A parent younger than this at the birth gets a warning (in seconds; 12 years of 365.25 days). */
export const MIN_PARENT_AGE = 12 * 365.25 * 86_400;

/* ------------------------------ phases ------------------------------- */

export const PhaseSchema = <T extends z.ZodTypeAny>(value: T) =>
  z.object({
    /** When the phase starts, in seconds; null means "from the start of the link". */
    at: z.number().int().nullable(),
    span: DateSpanSchema.nullable().default(null),
    value,
  });
export interface Phase<T> {
  at: number | null;
  span: z.infer<typeof DateSpanSchema> | null;
  value: T;
}

/** Phases in time order; "from the start" comes first. */
export function sortPhases<T extends { at: number | null }>(phases: readonly T[]): T[] {
  return [...phases].sort((a, b) => (a.at ?? Number.NEGATIVE_INFINITY) - (b.at ?? Number.NEGATIVE_INFINITY));
}

/** The phase in force at t, if any has started. */
export function phaseAt<T extends { at: number | null }>(phases: readonly T[], t: number): T | undefined {
  let found: T | undefined;
  for (const p of sortPhases(phases)) if (p.at === null || p.at <= t) found = p;
  return found;
}

/* ------------------------------ records ------------------------------ */

const Dated = {
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
};

/** A per-link attitude that overrides the bond's one, for each side. */
export const OverrideSchema = z
  .object({ fromA: AttitudeSchema.optional(), fromB: AttitudeSchema.optional() })
  .strict();

export const UnnamedParentSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  gender: z.enum(GENDERS).optional(),
});
export type UnnamedParent = z.infer<typeof UnnamedParentSchema>;

export const ParentageSchema = z.object({
  id: z.string().min(1),
  child: z.string().min(1),
  /** A person entry, or an unnamed parent placeholder. Exactly one is set. */
  parent: z.string().min(1).optional(),
  unnamed: z.string().min(1).optional(),
  kind: z.enum(PARENT_KINDS).default("biological"),
  legitimacy: z.array(PhaseSchema(z.enum(LEGITIMACY))).default([]),
  separation: z
    .object({
      kind: z.enum(SEPARATIONS),
      at: z.number().int().nullable().default(null),
      span: DateSpanSchema.nullable().default(null),
      event: z.string().optional(),
    })
    .optional(),
  knowledge: z.enum(KNOWLEDGE).default("known"),
  note: z.string().optional(),
  /** fromA = the child's attitude toward the parent for this link, fromB = the parent's. */
  override: OverrideSchema.optional(),
  ...Dated,
});
export type Parentage = z.infer<typeof ParentageSchema>;

export const PartnershipSchema = z.object({
  id: z.string().min(1),
  a: z.string().min(1),
  b: z.string().min(1),
  forms: z.array(PhaseSchema(z.enum(PARTNER_FORMS))).min(1),
  arrangement: z.enum(PARTNER_ARRANGEMENTS).optional(),
  /** Why it ended. Left empty, a partner's death ends it on its own. */
  endReason: z.enum(PARTNER_END_REASONS).optional(),
  /** Recognised by both, or claimed by one side only. */
  recognisedBy: z.enum(["both", "a", "b"]).default("both"),
  event: z.string().optional(),
  knowledge: z.enum(KNOWLEDGE).default("known"),
  note: z.string().optional(),
  override: OverrideSchema.optional(),
  ...Dated,
});
export type Partnership = z.infer<typeof PartnershipSchema>;

export const BOND_LAYERS = ["attitude", "sentiment", "informal"] as const;
export type BondLayer = (typeof BOND_LAYERS)[number];

/**
 * One phase of one bond layer. `dir` is "ab" (a toward b), "ba", or "both" for the informal
 * line, whose phases each say who holds them (`holder`): both, or one side only.
 */
export const BondPhaseSchema = z.object({
  layer: z.enum(BOND_LAYERS),
  dir: z.enum(["ab", "ba", "both"]),
  at: z.number().int().nullable(),
  span: DateSpanSchema.nullable().default(null),
  /** Attitude layer: the attitude, or null for "not set". */
  attitude: AttitudeSchema.nullable().optional(),
  /** Sentiment and informal layers: the labels; empty means none. */
  labels: z.array(z.string().min(1)).optional(),
  holder: z.enum(["both", "a", "b"]).optional(),
  event: z.string().optional(),
  note: z.string().optional(),
});
export type BondPhase = z.infer<typeof BondPhaseSchema>;

export const CohabitationSchema = z.object({
  place: z.string().optional(),
  note: z.string().optional(),
  ...Dated,
});
export type Cohabitation = z.infer<typeof CohabitationSchema>;

export const BondSchema = z.object({
  id: z.string().min(1),
  a: z.string().min(1),
  b: z.string().min(1),
  note: z.string().optional(),
  /** Confirmed twins. */
  twin: z.enum(["identical", "fraternal"]).optional(),
  phases: z.array(BondPhaseSchema).default([]),
  cohabitations: z.array(CohabitationSchema).default([]),
});
export type Bond = z.infer<typeof BondSchema>;

export const RoleLinkSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  holder: z.string().min(1),
  other: z.string().min(1),
  note: z.string().optional(),
  /** fromA = the holder's attitude for this link, fromB = the other's. */
  override: OverrideSchema.optional(),
  ...Dated,
});
export type RoleLink = z.infer<typeof RoleLinkSchema>;

export const PeopleDataSchema = z.object({
  unnamedParents: z.array(UnnamedParentSchema).default([]),
  parentages: z.array(ParentageSchema).default([]),
  partnerships: z.array(PartnershipSchema).default([]),
  bonds: z.array(BondSchema).default([]),
  roles: z.array(RoleLinkSchema).default([]),
  /** Derived relatives hidden from one person's page. */
  hiddenKin: z.array(z.object({ person: z.string(), other: z.string() })).default([]),
  /** Warnings dismissed on an entry, by key. */
  dismissed: z.array(z.object({ entry: z.string(), key: z.string() })).default([]),
  /** Living-together and neighbour suggestions accepted or rejected. */
  suggestionChoices: z
    .array(
      z.object({
        a: z.string(),
        b: z.string(),
        kind: z.enum(["cohabitation", "neighbour"]),
        choice: z.enum(["accepted", "rejected"]),
      }),
    )
    .default([]),
  /** Sentiment labels added by this world. */
  sentimentLabels: z.array(z.string().min(1)).default([]),
});
export type PeopleData = z.infer<typeof PeopleDataSchema>;
export const EMPTY_PEOPLE: PeopleData = PeopleDataSchema.parse({});

/* ------------------------------- words ------------------------------- */

type Gendered = readonly [male: string, female: string, neutral: string];
/** Pick the word for a gender: male, female, or the neutral word for anything else. */
export function gendered(words: Gendered, g: Gender | undefined): string {
  return g === "Male" ? words[0] : g === "Female" ? words[1] : words[2];
}
export const PARENT_WORD: Gendered = ["father", "mother", "parent"];
export const CHILD_WORD: Gendered = ["son", "daughter", "child"];
export const SIBLING_WORD: Gendered = ["brother", "sister", "sibling"];

export function partnerWord(form: PartnerForm, g: Gender | undefined): string {
  switch (form) {
    case "married":
    case "separated":
      return gendered(["husband", "wife", "spouse"], g);
    case "betrothed":
      return gendered(["fiancé", "fiancée", "betrothed"], g);
    case "morganatic":
      return `morganatic ${gendered(["husband", "wife", "spouse"], g)}`;
    case "secret_marriage":
      return `secret ${gendered(["husband", "wife", "spouse"], g)}`;
    case "consort":
      return "consort";
    case "concubine":
      return "concubine";
    case "common_law":
    case "other":
      return "partner";
  }
}

const ORDINALS = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
export const ordinal = (n: number) => ORDINALS[n] ?? `${n}th`;
const TIMES = ["", "once", "twice", "three times", "four times", "five times"];

/**
 * The word for a relative u generations up to the common ancestor and d down from it.
 * Parents, children and siblings have their own blocks, but are named here too.
 */
export function kinWord(u: number, d: number, g: Gender | undefined): string {
  const greats = (n: number) => "great-".repeat(Math.max(0, n));
  if (u === 1 && d === 0) return gendered(PARENT_WORD, g);
  if (u === 0 && d === 1) return gendered(CHILD_WORD, g);
  if (u === 1 && d === 1) return gendered(SIBLING_WORD, g);
  if (d === 0) return greats(u - 2) + gendered(["grandfather", "grandmother", "grandparent"], g);
  if (u === 0) return greats(d - 2) + gendered(["grandson", "granddaughter", "grandchild"], g);
  if (d === 1) return greats(u - 2) + gendered(["uncle", "aunt", "parent's sibling"], g);
  if (u === 1)
    return d === 2
      ? gendered(["nephew", "niece", "sibling's child"], g)
      : greats(d - 3) + gendered(["grandnephew", "grandniece", "sibling's grandchild"], g);
  const degree = Math.min(u, d) - 1;
  const removed = Math.abs(u - d);
  return `${ordinal(degree)} cousin${removed ? ` ${TIMES[removed] ?? `${removed} times`} removed` : ""}`;
}
