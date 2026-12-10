/** Types and relation kinds every new world starts with. Users can add their own. */
import { z } from "zod";

export const FAMILIES = [
  "place",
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
  t("world", "World", "place", "place"),
  t("continent", "Continent", "place", "place"),
  t("region", "Region", "place", "place"),
  t("state", "State", "place", "place"),
  t("city", "City", "place", "place"),
  t("district", "District", "place", "place"),
  t("street", "Street", "place", "place"),
  t("building", "Building", "place", "place"),
  t("floor", "Floor", "place", "place"),
  t("room", "Room", "place", "place"),
  t("landmark", "Landmark", "place", "place"),
  // People
  t("person", "Person", "person"),
  t("character", "Character", "person", "person"),
  t("deity", "Deity", "person", "person"),
  // Groups
  t("group", "Group", "group"),
  t("faction", "Faction", "group", "group"),
  t("dynasty", "Dynasty or house", "group", "group"),
  t("religion", "Religion", "group", "group"),
  t("organization", "Organization", "group", "group"),
  // Things
  t("thing", "Thing", "thing"),
  t("object", "Object", "thing", "thing"),
  t("artifact", "Artifact", "thing", "thing"),
  // Life
  t("life", "Living thing", "life"),
  t("species", "Species", "life", "life"),
  t("flora", "Flora", "life", "life"),
  t("fauna", "Fauna", "life", "life"),
  // Ideas
  t("idea", "Idea", "idea"),
  t("concept", "Concept", "idea", "idea"),
  t("language", "Language", "idea", "idea"),
  t("technology", "Technology", "idea", "idea"),
  t("law", "Law", "idea", "idea"),
  // Time
  t("event", "Event", "time"),
  t("war", "War", "time", "event"),
  t("battle", "Battle", "time", "event"),
  t("treaty", "Treaty", "time", "event"),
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
});
export type RelationKind = z.infer<typeof RelationKindSchema>;

const k = (
  id: string,
  forward: string,
  reverse: string,
  category: RelationKind["category"],
  symmetric = false,
): RelationKind => ({ id, forward, reverse, category, symmetric });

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
  k("born_in", "born in", "birthplace of", "location"),
  k("lives_in", "lives in", "home of", "location"),
  k("owns", "owns", "owned by", "ownership"),
  k("created", "created", "created by", "ownership"),
  k("participated_in", "took part in", "had participant", "event"),
  k("caused", "caused", "caused by", "event"),
];
