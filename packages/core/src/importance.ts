/**
 * How far an entry matters, the same scale for every kind of entry: a person, a battle, a guild,
 * a village. 1 is insignificant, 10 is cosmic. Lists, search and the chronology rank by it.
 */
export const IMPORTANCE_LEVELS = [
  { value: 1, id: "insignificant", name: "Insignificant", meaning: "Matters to no one in particular." },
  { value: 2, id: "personal", name: "Personal", meaning: "Matters to one person's life." },
  {
    value: 3,
    id: "circle",
    name: "Circle",
    meaning: "A few people: a household, a band of friends, a class of students.",
  },
  {
    value: 4,
    id: "community",
    name: "Community",
    meaning: "A school, a neighbourhood, a garrison, a parish, a guild hall.",
  },
  { value: 5, id: "local", name: "Local", meaning: "A town or a valley and those around it." },
  { value: 6, id: "regional", name: "Regional", meaning: "A region or a province." },
  { value: 7, id: "realm", name: "Realm", meaning: "A whole country, empire or faith." },
  { value: 8, id: "continental", name: "Continental", meaning: "Several realms, a continent." },
  { value: 9, id: "world", name: "World", meaning: "The whole world." },
  {
    value: 10,
    id: "cosmic",
    name: "Cosmic",
    meaning: "Beyond the world: the heavens, the gods, other planes.",
  },
] as const;

export const IMPORTANCE_MAX = 10;
/** A new entry starts as Local. */
export const IMPORTANCE_DEFAULT = 5;

export function importanceName(value: number): string {
  return IMPORTANCE_LEVELS.find((l) => l.value === value)?.name ?? String(value);
}

/** The old 1-5 stars on the new scale: 1 Personal, 2 Community, 3 Local, 4 Realm, 5 World. */
export function fromStars(stars: number): number {
  return [2, 2, 4, 5, 7, 9][Math.max(0, Math.min(5, Math.round(stars)))] as number;
}

/**
 * Banks that rate an entry on this scale, dated: how known a person or a place is, how far a
 * group reaches. Their blocks are `<prefix>-<level id>` (notability-realm, greach-world).
 */
export const SCALE_SLOTS = {
  notability: "notability",
  "place-notability": "place-notability",
  "group-reach": "greach",
} as const;

/** The ten levels as bank blocks, from cosmic down (the order banks list them in). */
export function scaleBlocks(prefix: string): [string, string, string][] {
  return [...IMPORTANCE_LEVELS].reverse().map((l) => [`${prefix}-${l.id}`, l.name, l.meaning]);
}

/** Blocks of the older scale banks, and the level each one became. */
export const SCALE_RENAMES: Record<string, string> = {
  "notability-minor": "notability-community",
  "notability-background": "notability-insignificant",
  "place-notability-world-famous": "place-notability-world",
  "place-notability-realm-known": "place-notability-realm",
  "place-notability-obscure": "place-notability-community",
  "greach-realm-wide": "greach-realm",
  "greach-international": "greach-continental",
  "greach-world-spanning": "greach-world",
  "greach-planar": "greach-cosmic",
};
