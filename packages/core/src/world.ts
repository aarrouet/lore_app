/**
 * In-memory world model and the reference implementation of every query
 * (filters, place tree over time, chronology scope, graph neighbourhood).
 *
 * The server will answer the same questions with SQL; its tests compare
 * against these functions on the Earth test world.
 */
import { IMPORTANCE_DEFAULT, IMPORTANCE_MAX } from "./importance.js";
import { LEGACY_TYPES, kindBlocks } from "./legacy-types.js";
import { z } from "zod";
import { CalendarSchema } from "./calendar.js";
import { DateSpanSchema, RangeSpansSchema } from "./dates.js";
import { EntryTypeSchema, FieldDefSchema, FieldValueSchema, RelationKindSchema } from "./defaults.js";
import { type Filter, resolveTimeRef } from "./filter.js";
import { EndKindSchema, StartKindSchema } from "./bounds.js";
import { PeopleDataSchema } from "./people.js";
import { type Coverage, type Layer, TerritoryDataSchema, byStrength, coverageRange } from "./territory.js";
import { BlockDataSchema, type Pick } from "./blocks.js";
import {
  type Membership,
  type Office,
  PolityDataSchema,
  type Reign,
  type SubjectLink,
  linkRange,
  memberKind,
  reignRange,
} from "./polity.js";
import { type TimeRange, TimeRangeSchema, isValidAt, overlaps } from "./time.js";
import { type Persistence, type RelationHolding, relationRange } from "./relations.js";
import {
  type Transition,
  type TransitionRole,
  TransitionSchema,
  lineageOf,
  transitionRole,
} from "./transitions.js";

export const STATUSES = ["idea", "draft", "canon", "retconned"] as const;

export const AliasSchema = z.object({
  name: z.string().min(1),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});

export const EntrySchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  title: z.string().min(1),
  aliases: z.array(AliasSchema).default([]),
  summary: z.string().default(""),
  /** How far the entry matters, 1 (insignificant) to 10 (cosmic): see IMPORTANCE_LEVELS. */
  importance: z.number().int().min(1).max(IMPORTANCE_MAX).default(IMPORTANCE_DEFAULT),
  tags: z.array(z.string()).default([]),
  status: z.enum(STATUSES).default("canon"),
  /** Lifespan, or for an event: when it happened. */
  time: TimeRangeSchema.optional(),
  /** The dates as typed, for display. */
  timeStart: DateSpanSchema.optional(),
  timeEnd: DateSpanSchema.optional(),
  /** "Since the beginning" instead of a start date; absent = "date". */
  startKind: StartKindSchema.optional(),
  /** "Still existing", "unknown" or "no later than"; absent = "date" with an end, "still" without. */
  endKind: EndKindSchema.optional(),
  /** Rich text body (TipTap / ProseMirror JSON). */
  body: z.unknown().optional(),
});
export type Entry = z.infer<typeof EntrySchema>;

export const RelationSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  role: z.string().optional(),
  note: z.string().optional(),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type Relation = z.infer<typeof RelationSchema>;

export const PlacementSchema = z.object({
  entry: z.string().min(1),
  parent: z.string().min(1),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type Placement = z.infer<typeof PlacementSchema>;

/**
 * A research tag: the entry is tagged with another (Catherine de' Medici with Paris), so filters
 * on Paris, France or Europe find her. Dated when it held only for a while.
 */
export const ResearchTagSchema = z.object({
  id: z.string().min(1).optional(),
  entry: z.string().min(1),
  target: z.string().min(1),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type ResearchTag = z.infer<typeof ResearchTagSchema>;

/** What an entry is to an event: someone who took part, a place with a role, a thing or idea. */
export const EVENT_PARTS = ["participant", "place", "thing"] as const;

export const EventPartSchema = z.object({
  id: z.string().min(1).optional(),
  entry: z.string().min(1),
  part: z.enum(EVENT_PARTS),
  /** Commander, signatory; theatre, origin; created, stolen. Any word. */
  role: z.string().optional(),
  /** The name of the side a participant was on (see sides). */
  side: z.string().optional(),
  /** What came of it for them: killed, crowned, exiled. */
  outcome: z.string().optional(),
  note: z.string().optional(),
});
export type EventPart = z.infer<typeof EventPartSchema>;

/** A named side of a battle or a treaty, with its own result and forces. */
export const EventSideSchema = z.object({
  name: z.string().min(1),
  result: z.string().optional(),
  forces: z.number().int().nonnegative().optional(),
});
export type EventSide = z.infer<typeof EventSideSchema>;

/**
 * Dated changes an event explains: a coverage, a reign, an office, a membership, a pick, or an
 * entry's start or end. The change keeps its own date.
 */
export const EVENT_CHANGE_KINDS = [
  "coverage",
  "reign",
  "office",
  "membership",
  "pick",
  "start",
  "end",
] as const;
export const EventChangeSchema = z.object({
  kind: z.enum(EVENT_CHANGE_KINDS),
  /** The row's id; for a start or an end, the entry's. */
  row: z.string().min(1),
});
export type EventChange = z.infer<typeof EventChangeSchema>;

export const EventDetailSchema = z.object({
  entry: z.string().min(1),
  location: z.string().optional(),
  parent: z.string().optional(),
  parts: z.array(EventPartSchema).default([]),
  sides: z.array(EventSideSchema).default([]),
  changes: z.array(EventChangeSchema).default([]),
});
export type EventDetail = z.infer<typeof EventDetailSchema>;

export const FieldValueRecordSchema = z.object({
  entry: z.string().min(1),
  field: z.string().min(1),
  value: FieldValueSchema,
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type FieldValueRecord = z.infer<typeof FieldValueRecordSchema>;

export const WorldDataSchema = z.object({
  name: z.string().min(1),
  calendars: z.array(CalendarSchema).min(1),
  types: z.array(EntryTypeSchema),
  relationKinds: z.array(RelationKindSchema),
  fields: z.array(FieldDefSchema).default([]),
  fieldValues: z.array(FieldValueRecordSchema).default([]),
  entries: z.array(EntrySchema),
  relations: z.array(RelationSchema),
  placements: z.array(PlacementSchema),
  events: z.array(EventDetailSchema),
  transitions: z.array(TransitionSchema).default([]),
  /** Family, partners, bonds and roles between people. */
  people: PeopleDataSchema.default(PeopleDataSchema.parse({})),
  /** Layers, zones and coverages: what covers each place. */
  territory: TerritoryDataSchema.default(TerritoryDataSchema.parse({})),
  /** Members, reigns, offices and subject links of polities. */
  polity: PolityDataSchema.default(PolityDataSchema.parse({})),
  /** Slots, blocks, dated picks and presets: traditions, tenets, laws, traits. */
  blocks: BlockDataSchema.default(BlockDataSchema.parse({})),
  /**
   * 10 when importance runs from 1 to 10 (see IMPORTANCE_LEVELS). Exports from before carry
   * none: their 1-5 stars are converted on import.
   */
  importanceScale: z.literal(IMPORTANCE_MAX).optional(),
  /** Research tags added by hand; automatic ones come from members, fields and the like. */
  researchTags: z.array(ResearchTagSchema).default([]),
});
export type WorldData = z.infer<typeof WorldDataSchema>;

/** Minimum importance shown by default, by depth of the scope in the place tree. */
export const DEFAULT_DETAIL_BY_DEPTH: readonly number[] = [7, 7, 5, 2];

export function detailThresholdForDepth(
  depth: number,
  table: readonly number[] = DEFAULT_DETAIL_BY_DEPTH,
): number {
  return table[Math.min(depth, table.length - 1)] as number;
}

export interface ScopeQuery {
  /** Place id; omit for the whole world. */
  scope?: string;
  from: number;
  to: number;
  /** Override the automatic threshold. */
  minImportance?: number;
  /** Raise the threshold until at most this many events are returned. */
  maxEvents?: number;
  filter?: Filter;
  /** Time cursor for "$t" in the filter. Defaults to `from`. */
  t?: number;
}

export interface ScopeResult {
  events: Entry[];
  /** Big events from outside the scope, shown faded for context. */
  context: Entry[];
  threshold: number;
  /** Events in scope and range that the threshold hid. */
  hiddenCount: number;
}

export interface GraphNode {
  entry: Entry;
  /** Not alive or existing at t. */
  faded: boolean;
}
export interface GraphEdge {
  relation: Relation;
}
export interface GraphResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** A coverage that holds at a date, and the place it really sits on (an ancestor, when inherited). */
export interface CoverageAt {
  coverage: Coverage;
  /** Set when the coverage sits on a place above this one and is shown here by inheritance. */
  inheritedFrom?: string;
}

export class WorldIndex {
  readonly data: WorldData;
  private readonly entries = new Map<string, Entry>();
  private readonly typeParent = new Map<string, string | undefined>();
  private readonly placementsByEntry = new Map<string, Placement[]>();
  private readonly placementsByParent = new Map<string, Placement[]>();
  private readonly relationsByEntry = new Map<string, Relation[]>();
  private readonly eventDetails = new Map<string, EventDetail>();
  private readonly subEvents = new Map<string, string[]>();
  private readonly persistence = new Map<string, Persistence>();
  private readonly transitionsByEntry = new Map<string, Transition[]>();
  private readonly layers = new Map<string, Layer>();
  private readonly coveragesByPlace = new Map<string, Coverage[]>();
  private readonly coveragesByHolder = new Map<string, Coverage[]>();
  private readonly membershipsByPolity = new Map<string, Membership[]>();
  private readonly reignsByPolity = new Map<string, Reign[]>();
  private readonly officesByPolity = new Map<string, Office[]>();
  private readonly subjectLinks: SubjectLink[] = [];
  private readonly picksByEntry = new Map<string, Pick[]>();

  constructor(data: WorldData) {
    this.data = data;
    for (const t of data.types) this.typeParent.set(t.id, t.parent);
    for (const k of data.relationKinds) this.persistence.set(k.id, k.persistence);
    for (const e of data.entries) {
      if (this.entries.has(e.id)) throw new Error(`Duplicate entry id ${e.id}`);
      this.entries.set(e.id, e);
    }
    for (const p of data.placements) {
      push(this.placementsByEntry, p.entry, p);
      push(this.placementsByParent, p.parent, p);
    }
    for (const r of data.relations) {
      push(this.relationsByEntry, r.from, r);
      if (r.to !== r.from) push(this.relationsByEntry, r.to, r);
    }
    for (const tr of data.transitions)
      for (const s of [...tr.before, ...tr.after]) push(this.transitionsByEntry, s.entry, tr);
    for (const l of data.territory.layers) this.layers.set(l.id, l);
    for (const c of data.territory.coverages) {
      push(this.coveragesByPlace, c.place, c);
      push(this.coveragesByHolder, c.holder, c);
    }
    for (const m of data.polity.memberships) push(this.membershipsByPolity, m.polity, m);
    for (const r of data.polity.reigns) push(this.reignsByPolity, r.polity, r);
    for (const o of data.polity.offices) push(this.officesByPolity, o.polity, o);
    this.subjectLinks.push(...data.polity.subjects);
    for (const p of data.blocks.picks) push(this.picksByEntry, p.entry, p);
    for (const d of data.events) {
      this.eventDetails.set(d.entry, d);
      if (d.parent) push(this.subEvents, d.parent, d.entry);
    }
  }

  get(id: string): Entry | undefined {
    return this.entries.get(id);
  }

  require(id: string): Entry {
    const e = this.entries.get(id);
    if (!e) throw new Error(`Unknown entry ${id}`);
    return e;
  }

  all(): Entry[] {
    return [...this.entries.values()];
  }

  /* ----------------------------- types ----------------------------- */

  typeIsA(type: string, ancestor: string): boolean {
    let current: string | undefined = type;
    const seen = new Set<string>();
    while (current !== undefined && !seen.has(current)) {
      if (current === ancestor) return true;
      seen.add(current);
      current = this.typeParent.get(current);
    }
    return false;
  }

  /**
   * Is an entry of this type? An old type id stands for what it became: "city" is a Place
   * holding the Settlement form, "deity" a Divine Person, "character" any Person.
   */
  isOfType(entry: Entry, type: string): boolean {
    const legacy = this.typeParent.has(type) ? undefined : LEGACY_TYPES[type];
    if (!legacy) return this.typeIsA(entry.type, type);
    if (!this.typeIsA(entry.type, legacy.type)) return false;
    return !legacy.signature.length || this.picksOf(entry.id).some((p) => legacy.signature.includes(p.block));
  }

  /* ------------------------- time and names ------------------------ */

  existsAt(id: string, t: number): boolean {
    return isValidAt(this.require(id).time, t);
  }

  /** The name valid at t: the latest-starting alias valid at t, else the title. */
  nameAt(id: string, t: number): string {
    const e = this.require(id);
    let best: { name: string; start: number } | undefined;
    for (const a of e.aliases) {
      if (a.valid && isValidAt(a.valid, t)) {
        const start = a.valid.start ?? Number.NEGATIVE_INFINITY;
        if (!best || start > best.start) best = { name: a.name, start };
      }
    }
    return best?.name ?? e.title;
  }

  /* --------------------------- place tree -------------------------- */

  parentAt(id: string, t: number): string | undefined {
    return this.placementsByEntry.get(id)?.find((p) => isValidAt(p.valid, t))?.parent;
  }

  /** Parents from nearest to the root. */
  ancestorsAt(id: string, t: number): string[] {
    const out: string[] = [];
    const seen = new Set<string>([id]);
    let current = this.parentAt(id, t);
    while (current !== undefined && !seen.has(current)) {
      out.push(current);
      seen.add(current);
      current = this.parentAt(current, t);
    }
    return out;
  }

  /** Breadcrumb from the root down to the entry itself. */
  breadcrumbAt(id: string, t: number): string[] {
    return [...this.ancestorsAt(id, t).reverse(), id];
  }

  depthAt(id: string, t: number): number {
    return this.ancestorsAt(id, t).length;
  }

  isInsideAt(id: string, place: string, t: number): boolean {
    return id === place || this.ancestorsAt(id, t).includes(place);
  }

  /** Entries directly inside `place` at t that exist at t. */
  childrenAt(place: string, t: number): string[] {
    return (this.placementsByParent.get(place) ?? [])
      .filter((p) => isValidAt(p.valid, t) && this.existsAt(p.entry, t))
      .map((p) => p.entry);
  }

  /* ---------------------------- relations -------------------------- */

  /** When a relation holds, given its own dates, its entries' lifespans and its kind. */
  relationRange(r: Relation): RelationHolding {
    return relationRange(
      r.valid,
      this.get(r.from)?.time,
      this.get(r.to)?.time,
      this.persistence.get(r.kind) ?? "lasting",
    );
  }

  /** Every relation of `id`, whatever the date. */
  relationsOf(id: string): Relation[] {
    return this.relationsByEntry.get(id) ?? [];
  }

  relationsAt(id: string, t: number, kind?: string): Relation[] {
    return this.relationsOf(id).filter(
      (r) => (kind === undefined || r.kind === kind) && isValidAt(this.relationRange(r).range, t),
    );
  }

  /** The other end of each relation of `id` valid at t. */
  relatedAt(id: string, t: number, kind?: string): string[] {
    return this.relationsAt(id, t, kind).map((r) => (r.from === id ? r.to : r.from));
  }

  /** Entries this one has a forward `kind` relation to at t (e.g. whom X is ruler_of). */
  outgoingAt(id: string, kind: string, t: number): string[] {
    return this.relationsAt(id, t, kind)
      .filter((r) => r.from === id)
      .map((r) => r.to);
  }

  incomingAt(id: string, kind: string, t: number): string[] {
    return this.relationsAt(id, t, kind)
      .filter((r) => r.to === id)
      .map((r) => r.from);
  }

  /* --------------------------- transitions ------------------------- */

  /** Every transition an entry takes part in, oldest first, with what it means for the entry. */
  transitionsOf(id: string): { transition: Transition; role: TransitionRole }[] {
    return (this.transitionsByEntry.get(id) ?? [])
      .map((transition) => ({ transition, role: transitionRole(transition, id)! }))
      .sort((a, b) => (a.transition.valid.start ?? 0) - (b.transition.valid.start ?? 0));
  }

  /** The transition an entry began with, if any. */
  originOf(id: string): Transition | undefined {
    return this.transitionsOf(id).find((x) => x.role === "origin")?.transition;
  }

  /** The transition an entry ended with, if any. */
  fateOf(id: string): Transition | undefined {
    return this.transitionsOf(id).find((x) => x.role === "fate")?.transition;
  }

  /**
   * Predecessors and successors through origins and fates, nearest first.
   * Roman Republic → Roman Empire: the Empire's predecessors are ["roman-republic"].
   */
  lineage(id: string, maxSteps = 20): { predecessors: string[]; successors: string[] } {
    return lineageOf(id, (x) => this.transitionsOf(x).map((r) => r.transition), maxSteps);
  }

  /* ---------------------------- territory -------------------------- */

  layer(id: string): Layer | undefined {
    return this.layers.get(id);
  }

  /** Layers in display order. */
  layerList(): Layer[] {
    return [...this.layers.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  }

  /** When a coverage holds: like a lasting relation, it ends with its place or its holder. */
  coverageRange(c: Coverage): TimeRange {
    return coverageRange(c, this.get(c.place)?.time, this.get(c.holder)?.time).range;
  }

  /** Every coverage sitting on this place, whatever the date. */
  coveragesOn(place: string): Coverage[] {
    return this.coveragesByPlace.get(place) ?? [];
  }

  /** Every coverage this entry holds, whatever the date. */
  coveragesHeldBy(holder: string): Coverage[] {
    return this.coveragesByHolder.get(holder) ?? [];
  }

  /**
   * What covers a place at t, layer by layer, strongest first. On a layer where the place has
   * nothing of its own, a layer that inherits shows what covers the nearest place above it.
   */
  coveragesAt(place: string, t: number, layerId?: string): CoverageAt[] {
    const out: CoverageAt[] = [];
    const layers = layerId === undefined ? this.layerList() : [this.layers.get(layerId)].filter((l) => !!l);
    const chain = [place, ...this.ancestorsAt(place, t)];
    for (const l of layers as Layer[]) {
      for (const [i, p] of chain.entries()) {
        const here = this.coveragesOn(p).filter(
          (c) => c.layer === l.id && isValidAt(this.coverageRange(c), t),
        );
        if (here.length) {
          out.push(
            ...here
              .sort(byStrength(l))
              .map((coverage) => (i === 0 ? { coverage } : { coverage, inheritedFrom: p })),
          );
          break;
        }
        if (!l.inherits) break;
      }
    }
    return out;
  }

  /** The coverages an entry holds at t (its territory, for a polity on the control layer). */
  heldAt(holder: string, t: number, layerId?: string): Coverage[] {
    return this.coveragesHeldBy(holder).filter(
      (c) => (layerId === undefined || c.layer === layerId) && isValidAt(this.coverageRange(c), t),
    );
  }

  /* ------------------------------ blocks --------------------------- */

  /** Every pick of an entry (traditions, tenets, traits, laws...), whatever the date. */
  picksOf(entry: string): Pick[] {
    return this.picksByEntry.get(entry) ?? [];
  }

  /**
   * Does an entry cover (on any layer) a place of one of these types during `range`, or a
   * place with one of them inside it? Used for block requirements ("covers a mountain range").
   */
  coversPlaceType(entry: string, placeTypes: readonly string[], range: TimeRange): boolean {
    const lo = range.start ?? -Infinity;
    const hi = range.end ?? Infinity;
    const blocks = new Set(kindBlocks(placeTypes));
    const fits = (id: string) => {
      const e = this.get(id);
      return (
        !!e &&
        (placeTypes.some((pt) => this.typeIsA(e.type, pt)) ||
          this.picksOf(id).some((p) => blocks.has(p.block)))
      );
    };
    return this.coveragesHeldBy(entry).some((c) => {
      const r = this.coverageRange(c);
      if (!((r.start ?? -Infinity) < hi && lo < (r.end ?? Infinity))) return false;
      if (fits(c.place)) return true;
      const below = (id: string, depth: number): boolean =>
        depth < 6 &&
        (this.placementsByParent.get(id) ?? []).some((p) => fits(p.entry) || below(p.entry, depth + 1));
      return below(c.place, 0);
    });
  }

  /** The blocks an entry has at t, optionally in one slot only. */
  blocksAt(entry: string, t: number, slot?: string): string[] {
    const life = this.get(entry)?.time;
    return this.picksOf(entry)
      .filter((p) => (slot === undefined || p.slot === slot) && isValidAt(p.valid, t) && isValidAt(life, t))
      .map((p) => p.block);
  }

  /**
   * The blocks an entry has at t, slot by slot, with what it inherits: a faith that sets nothing
   * in a slot takes what its religion has there, and that religion what its family has. Only
   * parents (in the hierarchy at t) whose type has the slot pass it on. `from` is the entry the
   * pick belongs to: the entry itself, or the ancestor it comes from.
   */
  effectiveBlocksAt(entry: string, t: number): { slot: string; block: string; from: string; pick: Pick }[] {
    const e = this.get(entry);
    if (!e || !isValidAt(e.time, t)) return [];
    const own = (id: string) => {
      const life = this.get(id)?.time;
      return this.picksOf(id).filter((p) => isValidAt(p.valid, t) && isValidAt(life, t));
    };
    const out = own(entry).map((pick) => ({ slot: pick.slot, block: pick.block, from: entry, pick }));
    const filled = new Set(out.map((x) => x.slot));
    const slots = new Map(this.data.blocks.slots.map((s) => [s.id, s]));
    const hasSlot = (id: string, slot: string) => {
      const type = this.get(id)?.type;
      const s = slots.get(slot);
      return !!type && !!s && s.appliesTo.some((a) => this.typeIsA(type, a));
    };
    for (const up of this.ancestorsAt(entry, t)) {
      const got = new Set<string>();
      for (const pick of own(up)) {
        if (filled.has(pick.slot) || !hasSlot(entry, pick.slot) || !hasSlot(up, pick.slot)) continue;
        out.push({ slot: pick.slot, block: pick.block, from: up, pick });
        got.add(pick.slot);
      }
      for (const s of got) filled.add(s);
    }
    return out;
  }

  /* ----------------------------- polities -------------------------- */

  /** The reign of a polity at t, if any (the first, when reigns overlap). */
  reignAt(polity: string, t: number): Reign | undefined {
    const life = this.get(polity)?.time;
    return (this.reignsByPolity.get(polity) ?? []).find((r) => isValidAt(reignRange(r, life).range, t));
  }

  /** Every reign of a polity, oldest first. */
  reignsOf(polity: string): Reign[] {
    const life = this.get(polity)?.time;
    return [...(this.reignsByPolity.get(polity) ?? [])].sort(
      (a, b) =>
        (reignRange(a, life).range.start ?? -Infinity) - (reignRange(b, life).range.start ?? -Infinity),
    );
  }

  /** The polities an entry rules at t (alone or with co-rulers). */
  ruledAt(ruler: string, t: number): string[] {
    return [...this.reignsByPolity.keys()].filter((p) => this.reignAt(p, t)?.rulers.includes(ruler)).sort();
  }

  /** The members of a polity at t, with their standing then. */
  membersAt(polity: string, t: number): Membership[] {
    return (this.membershipsByPolity.get(polity) ?? []).filter((m) =>
      isValidAt(linkRange(m, this.get(m.polity)?.time, this.get(m.member)?.time).range, t),
    );
  }

  /** Who held which office in a polity at t. */
  officesAt(polity: string, t: number): Office[] {
    return (this.officesByPolity.get(polity) ?? []).filter((o) =>
      isValidAt(linkRange(o, this.get(o.polity)?.time, this.get(o.holder)?.time).range, t),
    );
  }

  private subjectRange(s: SubjectLink): TimeRange {
    return linkRange(s, this.get(s.subject)?.time, this.get(s.overlord)?.time).range;
  }

  /** The polities directly under this one at t. */
  subjectsAt(overlord: string, t: number): SubjectLink[] {
    return this.subjectLinks.filter((s) => s.overlord === overlord && isValidAt(this.subjectRange(s), t));
  }

  /** The polities this one is directly under at t. */
  overlordsAt(subject: string, t: number): SubjectLink[] {
    return this.subjectLinks.filter((s) => s.subject === subject && isValidAt(this.subjectRange(s), t));
  }

  /** The places a polity holds at t through its subjects (their direct control, at any depth). */
  heldThroughSubjectsAt(overlord: string, t: number): Coverage[] {
    const out: Coverage[] = [];
    const seen = new Set<string>([overlord]);
    let frontier = this.subjectsAt(overlord, t).map((s) => s.subject);
    while (frontier.length) {
      const next: string[] = [];
      for (const p of frontier) {
        if (seen.has(p)) continue;
        seen.add(p);
        out.push(...this.heldAt(p, t, "control").filter((c) => c.strength === "direct"));
        next.push(...this.subjectsAt(p, t).map((s) => s.subject));
      }
      frontier = next;
    }
    return out;
  }

  /**
   * Does a culture or faith member cover any place the polity controls, at some moment of
   * `range`? Undefined for other members, which have no layer to check.
   */
  livesThere(m: Membership, range: TimeRange): boolean | undefined {
    if (!this.typeIsA(this.get(m.polity)?.type ?? "", "polity")) return undefined;
    const member = this.get(m.member);
    if (!member) return undefined;
    const kind = memberKind(member.type, (_t, a) => this.isOfType(member, a));
    if (kind !== "culture" && kind !== "faith") return undefined;
    const held = this.coveragesHeldBy(m.polity).filter((c) => c.layer === "control");
    const lives = this.coveragesHeldBy(m.member);
    const lo = range.start ?? -Infinity;
    const hi = range.end ?? Infinity;
    for (const pc of held) {
      const pr = this.coverageRange(pc);
      for (const mc of lives) {
        const mr = this.coverageRange(mc);
        const from = Math.max(lo, pr.start ?? -Infinity, mr.start ?? -Infinity);
        const to = Math.min(hi, pr.end ?? Infinity, mr.end ?? Infinity);
        if (from >= to && !(from === to && Number.isFinite(from))) continue;
        const at = Number.isFinite(from) ? from : Number.isFinite(to) ? to - 1 : 0;
        if (
          pc.place === mc.place ||
          this.isInsideAt(mc.place, pc.place, at) ||
          this.isInsideAt(pc.place, mc.place, at)
        )
          return true;
      }
    }
    return false;
  }

  /* ----------------------------- filters --------------------------- */

  matches(entry: Entry, filter: Filter, t: number): boolean {
    if ("and" in filter) return filter.and.every((f) => this.matches(entry, f, t));
    if ("or" in filter) return filter.or.some((f) => this.matches(entry, f, t));
    if ("not" in filter) return !this.matches(entry, filter.not, t);
    if ("type" in filter) return filter.type.some((ty) => this.isOfType(entry, ty));
    if ("tags" in filter) {
      const { any, all } = filter.tags;
      if (any && !any.some((tag) => entry.tags.includes(tag))) return false;
      if (all && !all.every((tag) => entry.tags.includes(tag))) return false;
      return true;
    }
    if ("inside" in filter) {
      const at = resolveTimeRef(filter.at, t);
      const located = this.locationOf(entry.id);
      if (located !== undefined) return this.isInsideAt(located, filter.inside, at);
      // A polity, a culture or a faith is where it covers places.
      return this.heldAt(entry.id, at).some((c) => this.isInsideAt(c.place, filter.inside, at));
    }
    if ("coveredBy" in filter) {
      const { holder, layer, strength } = filter.coveredBy;
      const at = resolveTimeRef(filter.coveredBy.at, t);
      return this.coveragesAt(entry.id, at, layer).some(
        (x) => x.coverage.holder === holder && (!strength || strength.includes(x.coverage.strength)),
      );
    }
    if ("covers" in filter) {
      const at = resolveTimeRef(filter.covers.at, t);
      return this.coveragesAt(filter.covers.place, at, filter.covers.layer).some(
        (x) => x.coverage.holder === entry.id,
      );
    }
    if ("hasBlock" in filter) {
      const at = resolveTimeRef(filter.hasBlock.at, t);
      const have = this.effectiveBlocksAt(entry.id, at).map((x) => x.block);
      return filter.hasBlock.blocks.some((b) => have.includes(b));
    }
    if ("rules" in filter) {
      const at = resolveTimeRef(filter.rules.at, t);
      return this.reignAt(filter.rules.polity, at)?.rulers.includes(entry.id) ?? false;
    }
    if ("subjectOf" in filter) {
      const { overlord, kind } = filter.subjectOf;
      const at = resolveTimeRef(filter.subjectOf.at, t);
      const seen = new Set<string>([overlord]);
      let frontier = [overlord];
      while (frontier.length) {
        const next: string[] = [];
        for (const p of frontier)
          for (const s of this.subjectsAt(p, at)) {
            if (kind && !kind.includes(s.kind)) continue;
            if (s.subject === entry.id) return true;
            if (!seen.has(s.subject)) {
              seen.add(s.subject);
              next.push(s.subject);
            }
          }
        frontier = next;
      }
      return false;
    }
    if ("memberOf" in filter) {
      const { polity, standing } = filter.memberOf;
      const at = resolveTimeRef(filter.memberOf.at, t);
      return this.membersAt(polity, at).some(
        (m) => m.member === entry.id && (!standing || standing.includes(m.standing)),
      );
    }
    if ("existsAt" in filter) return isValidAt(entry.time, resolveTimeRef(filter.existsAt, t));
    if ("existsBetween" in filter) {
      const [a, b] = filter.existsBetween;
      return overlaps(entry.time, resolveTimeRef(a, t), resolveTimeRef(b, t));
    }
    if ("importance" in filter) {
      const { gte, lte } = filter.importance;
      return (gte === undefined || entry.importance >= gte) && (lte === undefined || entry.importance <= lte);
    }
    if ("related" in filter) {
      const at = resolveTimeRef(filter.related.at, t);
      return this.relatedAt(entry.id, at, filter.related.kind).includes(filter.related.to);
    }
    if ("status" in filter) return filter.status.includes(entry.status);
    if ("text" in filter) {
      const q = filter.text.toLowerCase();
      return [entry.title, entry.summary, ...entry.aliases.map((a) => a.name)].some((s) =>
        s.toLowerCase().includes(q),
      );
    }
    const unknown: never = filter;
    throw new Error(`Unknown filter ${JSON.stringify(unknown)}`);
  }

  filter(filter: Filter, t: number): Entry[] {
    return this.all().filter((e) => this.matches(e, filter, t));
  }

  /** Where an entry sits for "inside" filters: itself for places, its location for events. */
  locationOf(id: string): string | undefined {
    const detail = this.eventDetails.get(id);
    if (detail) return detail.location;
    if (this.placementsByEntry.has(id)) return id;
    const e = this.get(id);
    return e && this.typeIsA(e.type, "place") ? id : undefined;
  }

  /* ---------------------------- chronology ------------------------- */

  isEvent(id: string): boolean {
    return this.eventDetails.has(id);
  }

  eventDetail(id: string): EventDetail | undefined {
    return this.eventDetails.get(id);
  }

  subEventsOf(id: string): string[] {
    return this.subEvents.get(id) ?? [];
  }

  /** Is the event located inside `scope`, judged at the moment the event starts? */
  private eventInScope(id: string, scope: string | undefined): boolean {
    if (scope === undefined) return true;
    const location = this.eventDetails.get(id)?.location;
    if (location === undefined) return false;
    const at = this.require(id).time?.start ?? 0;
    return this.isInsideAt(location, scope, at);
  }

  eventsInScope(q: ScopeQuery): ScopeResult {
    const t = q.t ?? q.from;
    const depth = q.scope === undefined ? 0 : this.depthAt(q.scope, q.from);
    const candidates: Entry[] = [];
    const outside: Entry[] = [];
    for (const id of this.eventDetails.keys()) {
      const e = this.require(id);
      if (!overlaps(e.time, q.from, q.to)) continue;
      if (q.filter && !this.matches(e, q.filter, t)) continue;
      (this.eventInScope(id, q.scope) ? candidates : outside).push(e);
    }
    let threshold = q.minImportance ?? detailThresholdForDepth(depth);
    const visible = () => candidates.filter((e) => e.importance >= threshold);
    while (q.maxEvents !== undefined && visible().length > q.maxEvents && threshold < IMPORTANCE_MAX)
      threshold++;
    const events = visible().sort(byStart);
    const context = q.scope === undefined ? [] : outside.filter((e) => e.importance >= 9).sort(byStart);
    return { events, context, threshold, hiddenCount: candidates.length - events.length };
  }

  /* ------------------------------ graph ---------------------------- */

  /** The focus entry and everything within `depth` relation steps at time t. */
  graphNeighborhood(focus: string, t: number, opts: { depth?: number; kinds?: string[] } = {}): GraphResult {
    const depth = opts.depth ?? 1;
    const seen = new Set<string>([focus]);
    const edges = new Map<string, Relation>();
    let frontier = [focus];
    for (let level = 0; level < depth; level++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const r of this.relationsAt(id, t)) {
          if (opts.kinds && !opts.kinds.includes(r.kind)) continue;
          edges.set(r.id, r);
          const other = r.from === id ? r.to : r.from;
          if (!seen.has(other)) {
            seen.add(other);
            next.push(other);
          }
        }
      }
      frontier = next;
    }
    return {
      nodes: [...seen].map((id) => ({ entry: this.require(id), faded: !this.existsAt(id, t) })),
      edges: [...edges.values()].map((relation) => ({ relation })),
    };
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function byStart(a: Entry, b: Entry): number {
  return (a.time?.start ?? Number.NEGATIVE_INFINITY) - (b.time?.start ?? Number.NEGATIVE_INFINITY);
}

export type { TimeRange };
