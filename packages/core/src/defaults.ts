/** Types and relation kinds every new world starts with. Users can add their own. */
import { z } from "zod";
import { PERSISTENCES } from "./relations.js";
import { PEOPLE_FIELDS } from "./people-banks.js";
import { PLACE_FIELDS } from "./place-banks.js";
import { GROUP_FIELDS } from "./group-banks.js";
import { EVENT_FIELDS } from "./event-banks.js";

export const FAMILIES = [
  "place",
  "polity",
  "person",
  "group",
  "thing",
  "life",
  "idea",
  "time",
  "gameplay",
  "meta",
] as const;
export type Family = (typeof FAMILIES)[number];

export const EntryTypeSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  family: z.enum(FAMILIES),
  /** Parent type: a City is a Place. Filters on a type include its sub-types. */
  parent: z.string().optional(),
});
export type EntryType = z.infer<typeof EntryTypeSchema>;

const t = (id: string, name: string, family: Family, parent?: string): EntryType =>
  parent ? { id, name, family, parent } : { id, name, family };

export const DEFAULT_TYPES: readonly EntryType[] = [
  // Places
  t("place", "Place", "place"),
  // What a place is (land, a settlement, a building, a room...) is its form, picked on its page.
  // Polities: whoever rules land or people. A place is geography only; polities cover places.
  t("polity", "Polity", "polity"),
  t("state", "Country", "polity", "polity"),
  t("city-state", "City-state", "polity", "polity"),
  t("tribe", "Tribe or clan", "polity", "polity"),
  t("province", "Province or vassal", "polity", "polity"),
  // People
  t("person", "Person", "person"),
  // What a person is (mortal, divine, undead...) is their nature, picked on their page.
  // Groups
  t("group", "Group", "group"),
  // What a group is (a family, an order, a guild...) is its kind, picked on its page.
  // Religions keep their own types: their faith tree and doctrines are built on them.
  t("religion", "Religion", "group", "group"),
  // A religion family groups religions; a faith is what people believe (heresies and sects too).
  t("religion-family", "Religion family", "group", "religion"),
  t("faith", "Faith", "group", "religion"),
  // Things
  t("thing", "Thing", "thing"),
  t("object", "Object", "thing", "thing"),
  t("artifact", "Artifact", "thing", "thing"),
  t("resource", "Resource", "thing", "thing"),
  // Life
  t("life", "Living thing", "life"),
  t("species", "Species", "life", "life"),
  t("flora", "Flora", "life", "life"),
  t("fauna", "Fauna", "life", "life"),
  t("biome", "Biome", "life", "life"),
  // Ideas
  t("idea", "Idea", "idea"),
  t("concept", "Concept", "idea", "idea"),
  t("language", "Language", "idea", "idea"),
  t("technology", "Technology", "idea", "idea"),
  t("law", "Law", "idea", "idea"),
  t("magic-tradition", "Magic tradition", "idea", "idea"),
  t("government", "Government type", "idea", "idea"),
  t("title", "Title or office", "idea", "idea"),
  t("occupation", "Occupation", "idea", "idea"),
  // Time
  t("event", "Event", "time"),
  t("era", "Era", "time"),
  // Meta
  t("note", "Note", "meta"),
  t("story-arc", "Story arc", "meta"),
];

export const RELATION_CATEGORIES = [
  "family",
  "social",
  "political",
  "location",
  "ownership",
  "event",
] as const;

export const RelationKindSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  forward: z.string().min(1),
  reverse: z.string().min(1),
  category: z.enum(RELATION_CATEGORIES),
  symmetric: z.boolean(),
  /** Permanent kinds never end on their own; lasting ones end with the first entry to end. */
  persistence: z.enum(PERSISTENCES).default("lasting"),
});
export type RelationKind = z.infer<typeof RelationKindSchema>;

const k = (
  id: string,
  forward: string,
  reverse: string,
  category: RelationKind["category"],
  symmetric = false,
): RelationKind => ({
  id,
  forward,
  reverse,
  category,
  symmetric,
  persistence: PERMANENT_KINDS.includes(id) ? "permanent" : "lasting",
});

/** Once true, always true: being someone's child, being born somewhere, having taken part. */
export const PERMANENT_KINDS: readonly string[] = [
  "parent_of",
  "sibling_of",
  "born_in",
  "created",
  "caused",
  "participated_in",
  "led_to",
  "answered",
  "ended",
  "commemorates",
];

export const DEFAULT_RELATION_KINDS: readonly RelationKind[] = [
  k("parent_of", "parent of", "child of", "family"),
  k("sibling_of", "sibling of", "sibling of", "family", true),
  k("spouse_of", "spouse of", "spouse of", "family", true),
  k("lover_of", "lover of", "lover of", "social", true),
  k("friend_of", "friend of", "friend of", "social", true),
  k("rival_of", "rival of", "rival of", "social", true),
  k("enemy_of", "enemy of", "enemy of", "social", true),
  k("mentor_of", "mentor of", "student of", "social"),
  k("serves", "serves", "served by", "political"),
  k("ruler_of", "ruler of", "ruled by", "political"),
  k("leader_of", "leader of", "led by", "political"),
  k("member_of", "member of", "has member", "political"),
  k("allied_with", "allied with", "allied with", "political", true),
  k("at_war_with", "at war with", "at war with", "political", true),
  k("controls", "controls", "controlled by", "political"),
  // Between groups (and groups and polities)
  k("patron_of", "patron of", "client of", "political"),
  k("front_for", "front for", "hidden behind", "political"),
  k("recruits_from", "recruits from", "recruited by", "political"),
  k("persecutes", "persecutes", "persecuted by", "political"),
  k("infiltrated", "has infiltrated", "infiltrated by", "political"),
  k("owes_fealty_to", "owes fealty to", "receives fealty from", "political"),
  k("born_in", "born in", "birthplace of", "location"),
  k("holy_site_of", "holy site of", "holy site", "location"),
  k("lives_in", "lives in", "home of", "location"),
  k("owns", "owns", "owned by", "ownership"),
  k("created", "created", "created by", "ownership"),
  // Who took part in an event is on the event itself (see EventPartSchema).
  k("caused", "caused", "caused by", "event"),
  k("led_to", "led to", "followed from", "event"),
  k("answered", "answered", "answered by", "event"),
  k("ended", "ended", "ended by", "event"),
  k("commemorates", "commemorates", "commemorated by", "event"),
];

export const FIELD_KINDS = ["text", "number", "entry", "choice"] as const;

export const FieldDefSchema = z.object({
  /** Type the field belongs to; sub-types inherit it. */
  type: z.string().min(1),
  key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().min(1),
  kind: z.enum(FIELD_KINDS),
  /** Can hold different values over time (a capital, a title). */
  timeVarying: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  sort: z.number().int().default(0),
  /**
   * Shows only on entries that pick one of these blocks: a nature or calling's own fields
   * (Turned by for the Undead, Faith served for Clergy). Empty: always.
   */
  when: z.array(z.string()).optional(),
  /**
   * For entry fields: the types it may link to, sub-types included (a language for Languages
   * spoken, a place for Place of death). Empty: any entry.
   */
  targets: z.array(z.string()).optional(),
  /**
   * For entry fields: what fits exactly, among the targets: entries holding one of these blocks
   * (a burial ground for Burial place). Others are offered on request.
   */
  prefer: z.array(z.string()).optional(),
});
export type FieldDef = z.infer<typeof FieldDefSchema>;

/** A field value: text, a number, or a link to another entry. */
export const FieldValueSchema = z.union([
  z.string(),
  z.number(),
  z.object({ entry: z.string().min(1) }).strict(),
]);
export type FieldValue = z.infer<typeof FieldValueSchema>;

const f = (
  type: string,
  key: string,
  label: string,
  kind: FieldDef["kind"],
  timeVarying: boolean,
  sort: number,
  options?: string[],
): FieldDef =>
  options
    ? { type, key, label, kind, timeVarying, sort, options }
    : { type, key, label, kind, timeVarying, sort };

/** What each entry field links to: [field key, targets, preferred blocks]. Keyed by type.key. */
export const FIELD_TARGETS: Readonly<Record<string, readonly [string[], string[]?]>> = {
  "polity.capital": [["place"], ["form-settlement"]],
  "polity.religion": [["religion"]],
  "polity.government_type": [["government"]],
  "polity.seat": [["place"], ["function-seat"]],
  "polity.ruling_class": [["group"], ["kind-social-class"]],
  "person.titles": [["title"]],
  "person.occupation": [["occupation"]],
  "person.species": [["species"]],
  "person.death_place": [["place"]],
  "group.founder": [["person", "group", "polity"]],
  "group.seat": [["place"], ["function-seat"]],
  "group.within": [["polity", "group"]],
  "group.leader": [["person"]],
  "group.target": [["person", "polity", "group", "law"]],
  "group.result": [["event"]],
  "group.head_title": [["title"]],
  "group.patron": [["person"], ["nature-divine"]],
  "group.group_language": [["language"]],
  "group.charter": [["thing", "law"]],
  "group.loyal_to": [["polity", "person", "group"]],
  "group.front": [["group", "place"]],
  "group.base": [["place"]],
  // People
  "person.languages": [["language"]],
  "person.burial_place": [["place"], ["function-burial"]],
  "person.ageless_since": [["thing", "idea", "event", "life"]],
  "person.bound_to": [["place", "thing", "person"]],
  "person.past_life": [["person"]],
  "person.turned_by": [["person"]],
  "person.turning_event": [["event"]],
  "person.creator": [["person", "group"]],
  "person.made_at": [["place"], ["function-production", "function-magic-site"]],
  "person.mind_seat": [["person", "place", "thing"]],
  "person.voice_of": [["person"]],
  "person.real_figure": [["person"]],
  "person.house": [["group"], ["kind-family"]],
  "person.liege": [["person"]],
  "person.clergy_faith": [["religion"]],
  "person.clergy_seat": [["place"], ["function-holy-site"]],
  "person.magic_tradition": [["magic-tradition"]],
  "person.school": [
    ["place", "group"],
    ["function-learning", "kind-institution", "kind-order"],
  ],
  "person.guild": [["group"], ["kind-guild"]],
  "person.handler": [["person"]],
  "person.employer": [["person", "group", "polity"]],
  "person.workplace": [["place"]],
  // Places
  "place.source": [["place"]],
  "place.mouth": [["place"], ["form-waterbody"]],
  "place.entrance": [["place"]],
  "place.founders": [["person", "group", "polity"]],
  "place.water_source": [["place"], ["form-waterbody"]],
  "place.commissioned_by": [["person", "group", "polity"]],
  "place.built_by": [["person", "group"]],
  "place.owner": [["person", "group", "polity"]],
  "place.keys": [["person", "group"]],
  "place.position": [["place"]],
  "place.home_port": [["place"], ["function-port"]],
  "place.captain": [["person"]],
  "place.plane_ruler": [["person", "group", "polity"]],
  "place.seat_of": [["polity", "group"]],
  "place.holy_to": [["religion"]],
  "place.deity": [["person"], ["nature-divine"]],
  "place.guards": [["person", "group", "polity"]],
  "place.waters": [["place"], ["form-waterbody"]],
  "place.draws_on": [["thing", "life", "place"], []],
  "place.household_head": [["person"]],
  "place.tradition": [["magic-tradition"]],
};

/** A field with what it links to filled in from FIELD_TARGETS. */
export function withTargets(def: FieldDef): FieldDef {
  const t = FIELD_TARGETS[`${def.type}.${def.key}`];
  if (!t || def.kind !== "entry") return def;
  const [targets, prefer] = t;
  return { ...def, targets: [...targets], ...(prefer?.length ? { prefer: [...prefer] } : {}) };
}

/** The Climate bank's names, also offered by the Climate fact. */
export const CLIMATES = [
  "Polar",
  "Subarctic",
  "Temperate",
  "Mediterranean",
  "Arid",
  "Monsoon",
  "Tropical",
  "Magical",
];

const BASE_FIELDS: readonly FieldDef[] = [
  f("place", "population", "Population", "number", true, 10),
  f("place", "climate", "Climate", "choice", false, 20, CLIMATES),
  f("polity", "capital", "Capital", "entry", true, 1),
  f("polity", "government", "Government", "choice", true, 2, [
    "Monarchy",
    "Empire",
    "Republic",
    "Theocracy",
    "Oligarchy",
    "Confederation",
    "Other",
  ]),
  f("polity", "religion", "State religion", "entry", true, 3),
  f("polity", "government_type", "Government type", "entry", true, 3),
  f("polity", "seat", "Seat of government", "entry", true, 4),
  f("polity", "ruling_class", "Ruling class", "entry", true, 5),
  f("polity", "motto", "Motto", "text", true, 6),
  f("polity", "colours", "Colours", "text", true, 7),
  f("person", "titles", "Titles", "entry", true, 1),
  f("person", "occupation", "Occupation", "entry", true, 2),
  f("person", "species", "Species", "entry", false, 3),
  f("person", "gender", "Gender", "choice", true, 4, ["Male", "Female", "Neutral", "Other", "Unknown"]),
  f("person", "fate", "Fate", "choice", true, 5, [
    "Alive",
    "Missing",
    "Presumed dead",
    "Dead",
    "Undead",
    "Ascended",
    "Imprisoned",
  ]),
  f("person", "death_place", "Place of death", "entry", false, 7),
  f("group", "founder", "Founder", "entry", false, 1),
  f("group", "seat", "Seat", "entry", true, 2),
  f("religion", "adherents", "Name of the faithful", "text", false, 20),
  f("religion", "head_title", "Title of the head of faith", "text", true, 21),
  f("religion", "scriptures", "Scriptures", "text", false, 22),
  f("religion", "deities", "Deities and spirits", "text", false, 23),
  f("religion", "afterlife", "Cosmology and afterlife", "text", false, 24),
  f("event", "outcome", "Outcome", "text", false, 1),
  f("thing", "material", "Material", "text", false, 1),
  f("life", "habitat", "Habitat", "text", false, 1),
  ...PEOPLE_FIELDS,
  ...PLACE_FIELDS,
  ...GROUP_FIELDS,
  ...EVENT_FIELDS,
];

export const DEFAULT_FIELDS: readonly FieldDef[] = BASE_FIELDS.map(withTargets);

/** Fields that apply to a type: its own plus those of every parent type, parents first. */
export function fieldsForType(
  type: string,
  types: readonly EntryType[],
  fields: readonly FieldDef[],
): FieldDef[] {
  const parent = new Map(types.map((t) => [t.id, t.parent]));
  const chain: string[] = [];
  for (let t: string | undefined = type; t !== undefined && !chain.includes(t); t = parent.get(t))
    chain.unshift(t);
  return chain.flatMap((t) => fields.filter((d) => d.type === t).sort((a, b) => a.sort - b.sort));
}

/** Of a type's fields, those open for an entry holding these blocks (see FieldDef.when). */
export function openFields(fields: readonly FieldDef[], held: ReadonlySet<string>): FieldDef[] {
  return fields.filter((d) => !d.when?.length || d.when.some((b) => held.has(b)));
}

/**
 * In-world entries (everything but the meta family: notes, story arcs) must have a start date.
 * Out-of-world entries have no dates and always show.
 */
export function needsStartDate(type: string, types: readonly EntryType[]): boolean {
  return types.find((t) => t.id === type)?.family !== "meta";
}
