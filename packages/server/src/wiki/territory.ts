/**
 * The territory part of an entry's page at the time cursor t: for a place, what covers it on
 * each layer (its own coverages, or what it inherits from the places above it) and its zones;
 * for a polity, a culture, a faith or any other holder, the places it covers.
 */
import { type Coverage, byStrength, coverageRange, isValidAt, rangeToText, termName } from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import type { Ref } from "./view.js";

type Formatter = { range: (spans: Coverage["spans"] | undefined | null) => string | null };

export function territoryView(w: WorldDb, id: string, t: number, ref: (id: string) => Ref, fmt: Formatter) {
  const entry = w.getEntry(id);
  const isPlace = w.typeIsA(entry.type, "place");
  const layers = w.territory.layers();
  const layerById = new Map(layers.map((l) => [l.id, l]));
  const ctx = w.dateContext();
  const lifeCache = new Map<string, { start: number | null; end: number | null } | undefined>();
  const life = (eid: string) => {
    if (!lifeCache.has(eid)) lifeCache.set(eid, w.getEntry(eid).time);
    return lifeCache.get(eid);
  };
  const zoneNames = new Map<string, string>();
  const zoneName = (zid: string) => {
    if (!zoneNames.has(zid)) zoneNames.set(zid, w.territory.zone(zid).name);
    return zoneNames.get(zid) as string;
  };
  const holds = (c: Coverage) => isValidAt(coverageRange(c, life(c.place), life(c.holder)).range, t);
  const view = (c: Coverage, inheritedFrom?: string) => ({
    id: c.id,
    layer: c.layer,
    layerName: layerById.get(c.layer)?.name ?? c.layer,
    place: ref(c.place),
    zone: c.zone ? { id: c.zone, name: zoneName(c.zone) } : null,
    holder: ref(c.holder),
    holderExists: w.existsAt(c.holder, t),
    strength: c.strength,
    share: c.share ?? null,
    certainty: c.certainty,
    note: c.note ?? null,
    /** A landholding's rights and duties. */
    terms: (c.terms ?? []).map((tid) => ({ id: tid, name: termName(tid) })),
    /** The typed dates; none means "while both the place and the holder exist". */
    time: fmt.range(c.spans),
    timeText: c.spans ? rangeToText(c.spans.start, c.spans.end, ctx) : "",
    current: holds(c),
    inheritedFrom: inheritedFrom ? ref(inheritedFrom) : null,
  });
  const sorted = (cs: Coverage[]) =>
    [...cs].sort((a, b) => {
      const la = layerById.get(a.layer);
      const lb = layerById.get(b.layer);
      return (
        (la?.sort ?? 99) - (lb?.sort ?? 99) ||
        (la ? byStrength(la)(a, b) : 0) ||
        (a.valid?.start ?? -Infinity) - (b.valid?.start ?? -Infinity)
      );
    });

  // On a place: each layer's coverages at t, inherited from above when the place has none.
  const here: ReturnType<typeof view>[] = [];
  const own = isPlace ? w.territory.coverages("WHERE place_id = ?", [id]) : [];
  if (isPlace) {
    const chain = w.breadcrumbAt(id, t).reverse(); // the place, then its parents
    const onPlace = new Map<string, Coverage[]>();
    const on = (p: string) => {
      if (!onPlace.has(p)) onPlace.set(p, p === id ? own : w.territory.coverages("WHERE place_id = ?", [p]));
      return onPlace.get(p) as Coverage[];
    };
    for (const l of layers) {
      for (const [i, p] of chain.entries()) {
        const live = on(p).filter((c) => c.layer === l.id && holds(c));
        if (live.length) {
          here.push(...sorted(live).map((c) => view(c, i === 0 ? undefined : p)));
          break;
        }
        if (!l.inherits) break;
      }
    }
  }
  const held = w.territory.coverages("WHERE holder_id = ?", [id]);
  const placesConcerned = [...new Set([...(isPlace ? [id] : []), ...held.map((c) => c.place)])];
  const issues = placesConcerned.length ? w.territory.issues(placesConcerned) : [];
  const mine = new Set([...own, ...held].map((c) => c.id));

  return {
    isPlace,
    /** Layers this entry may hold places on (a Culture group on Culture, any group on Landholdings). */
    holderLayers: layers
      .filter((l) => !l.holderTypes.length || l.holderTypes.some((ht) => w.entryIsA(id, ht)))
      .map((l) => l.id),
    /** What covers this place at t, layer by layer (inherited ones carry `inheritedFrom`). */
    here,
    /** Every coverage on this place, at any date. */
    allHere: sorted(own).map((c) => view(c)),
    zones: isPlace
      ? w.territory.zones(id).map((z) => ({ id: z.id, name: z.name, note: z.note ?? null }))
      : [],
    /** Places this entry covers, at any date (`current` says which hold at t). */
    held: sorted(held).map((c) => view(c)),
    /** Coverage problems that concern this page. */
    issues: issues
      .filter((i) => i.place === id || i.coverages.some((c) => mine.has(c)))
      .map((i) => ({ code: i.code, message: i.message, coverages: i.coverages })),
  };
}

export type TerritoryView = ReturnType<typeof territoryView>;
