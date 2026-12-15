/**
 * Entry types that natures, forms and kinds replaced. A Character is a Person; a Deity is a Person of
 * the Divine nature; a City is a Place of the Settlement form, a Ruin a ruined Structure.
 * Worlds that still have them are converted when they open, and the API still accepts their ids
 * as shorthands when creating an entry or listing entries.
 */
import { NATURES } from "./people-banks.js";
import { PLACE_TYPE_DEFAULTS } from "./place-banks.js";
import { GROUP_KINDS } from "./group-banks.js";
import { EVENT_TYPE_KINDS } from "./event-banks.js";

export interface LegacyType {
  /** The type the entry gets instead. */
  type: "person" | "place" | "group" | "event";
  /** Picks it gets, each in a slot it picks nothing in. */
  blocks: readonly string[];
  /** What it stands for, for "covers a mountain range" requirements and lists. */
  signature: readonly string[];
}

const SIGNATURE: Record<string, readonly string[]> = {
  island: ["terrain-coast"],
  sea: ["form-waterbody"],
  river: ["form-waterbody"],
  mountains: ["terrain-mountains"],
  forest: ["terrain-forest"],
  desert: ["terrain-desert"],
  ruin: ["condition-ruined"],
};

const K = GROUP_KINDS;
const kindOf = (kind: string): LegacyType => ({ type: "group", blocks: [kind], signature: [kind] });

export const LEGACY_TYPES: Readonly<Record<string, LegacyType>> = {
  character: { type: "person", blocks: [], signature: [] },
  // Groups: a Dynasty is a Group of the Family kind, an Organization any order, guild or company.
  dynasty: kindOf(K.family),
  culture: kindOf(K.culture),
  estate: kindOf(K.social),
  faction: kindOf(K.faction),
  organization: {
    type: "group",
    blocks: [K.guild],
    signature: [K.order, K.guild, K.institution, K.military, K.secret, K.band],
  },
  deity: { type: "person", blocks: [NATURES.divine], signature: [NATURES.divine] },
  // Events: a War is an Event of the Conflict kind and the War subkind, a Treaty a Politics one.
  ...Object.fromEntries(
    Object.entries(EVENT_TYPE_KINDS).map(([id, [kind, sub]]) => [
      id,
      { type: "event", blocks: [kind, sub], signature: [sub] } satisfies LegacyType,
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(PLACE_TYPE_DEFAULTS).map(([id, blocks]) => [
      id,
      { type: "place", blocks, signature: SIGNATURE[id] ?? [blocks[0]!] } satisfies LegacyType,
    ]),
  ),
};

/**
 * The blocks a place must hold to count as one of these kinds: a block id stands for itself,
 * an old type id for what it stands for (an island has a coast, a sea is a waterbody).
 */
export function kindBlocks(kinds: readonly string[]): string[] {
  return [...new Set(kinds.flatMap((k) => LEGACY_TYPES[k]?.signature ?? [k]))];
}

/**
 * What picking a nature or form when creating an entry brings with it: a Settlement is also
 * drawn as a point at settlement tier, as a City was. A nature is just itself.
 */
export function kindPicks(kind: string): string[] {
  const like = Object.values(PLACE_TYPE_DEFAULTS).find((d) => d[0] === kind);
  return like ? like.slice(0, 3) : [kind];
}
