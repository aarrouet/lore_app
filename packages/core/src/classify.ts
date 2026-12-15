/**
 * How the nested list sorts the entries inside a parent into sections: a place by its form,
 * then the kind of that form (a Settlement by size, a Waterbody by water type, a Landform by
 * terrain or map tier); a group by its kind, then its subtype; a person by nature, then calling;
 * an event by its kind, then its subkind (Conflict, then Battles and Sieges).
 * Other entries go by their type. Sections only show where the entries inside differ.
 */
import { GROUP_KINDS } from "./group-banks.js";
import { NATURES } from "./people-banks.js";
import { FORMS } from "./place-banks.js";
import { SUBKIND_SLOTS } from "./event-banks.js";

/** Stands for the entry's own type (Religion family, Religion, Faith under the Faith kind). */
export const BY_TYPE = "@type";

export interface KindPath {
  /** The slot that gives the first level, for entries of this top type. */
  slot: string;
  /** The slots tried in order for the second level, per first-level block. */
  then: Record<string, readonly string[]>;
  /** For first-level blocks not listed in `then`. */
  otherwise?: readonly string[];
}

export const KIND_PATHS: Record<string, KindPath> = {
  place: {
    slot: "form",
    then: {
      [FORMS.landform]: ["terrain", "map-tier"],
      [FORMS.waterbody]: ["water-type"],
      [FORMS.settlement]: ["size-tier"],
      [FORMS.structure]: ["structure-type"],
      [FORMS.room]: ["room-type"],
      [FORMS.route]: ["route-kind"],
      [FORMS.mobile]: ["carrier"],
      [FORMS.otherworldly]: ["plane-kind"],
    },
  },
  group: {
    slot: "group-kind",
    then: {
      [GROUP_KINDS.faith]: [BY_TYPE],
      [GROUP_KINDS.family]: ["family-type"],
      [GROUP_KINDS.culture]: ["culture-way-of-life"],
      [GROUP_KINDS.social]: ["class-rank"],
      [GROUP_KINDS.military]: ["military-arm"],
    },
  },
  event: {
    slot: "event-kind",
    then: Object.fromEntries(Object.entries(SUBKIND_SLOTS).map(([kind, sub]) => [kind, [sub]])),
  },
  person: {
    slot: "nature",
    then: { [NATURES.divine]: ["divine-rank"] },
    otherwise: ["calling"],
  },
};
