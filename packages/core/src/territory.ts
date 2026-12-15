/**
 * Territory: what covers a place.
 *
 * A place is geography only. Who rules it, which cultures live there, what people believe,
 * which biome or magic covers it: each is a dated **coverage** on a named **layer**. A
 * coverage says "on this layer, this place (or a zone of it) is covered by this holder, with
 * this strength, during these dates". Many coverages can sit on one place on one layer: a
 * region 70% Norvic and 30% Elden, or half held by a kingdom and half occupied by another.
 *
 * A zone is a part of one place without a page of its own ("north of the river"). It can be
 * promoted to a full place later; its coverages move with it.
 */
import { HOLDING_TENURES } from "./holdings.js";
import { z } from "zod";
import { RangeSpansSchema } from "./dates.js";
import { type RelationHolding, relationRange } from "./relations.js";
import { type TimeRange, TimeRangeSchema, isValidAt } from "./time.js";

export const CERTAINTIES = ["certain", "claimed", "believed", "disputed"] as const;
export type Certainty = (typeof CERTAINTIES)[number];

export const LayerSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  /** Entry types a holder may have (sub-types included). Empty: any entry. */
  holderTypes: z.array(z.string().min(1)).default([]),
  /** The layer's own strength words, strongest first. */
  strengths: z.array(z.string().min(1)).min(1),
  /** Shares on one place should not add up to more than 100% at any date. */
  addsUp: z.boolean().default(false),
  /** A place with nothing of its own on this layer shows what covers its parent place. */
  inherits: z.boolean().default(true),
  /** Strengths only one holder can have over the same whole area at the same date. */
  exclusive: z.array(z.string().min(1)).default([]),
  sort: z.number().int().default(0),
});
export type Layer = z.infer<typeof LayerSchema>;

export const ZoneSchema = z.object({
  id: z.string().min(1),
  place: z.string().min(1),
  name: z.string().min(1),
  note: z.string().optional(),
});
export type Zone = z.infer<typeof ZoneSchema>;

export const CoverageSchema = z.object({
  id: z.string().min(1),
  layer: z.string().min(1),
  place: z.string().min(1),
  /** Only part of the place is covered. */
  zone: z.string().min(1).optional(),
  holder: z.string().min(1),
  strength: z.string().min(1),
  /** Share of the place (or zone), in percent. */
  share: z.number().min(0).max(100).optional(),
  certainty: z.enum(CERTAINTIES).default("certain"),
  note: z.string().optional(),
  /** A holding's rights and duties (see HOLDING_TERMS): its own laws, free of taxes, may sell... */
  terms: z.array(z.string().min(1)).optional(),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type Coverage = z.infer<typeof CoverageSchema>;

export const TerritoryDataSchema = z.object({
  layers: z.array(LayerSchema).default([]),
  zones: z.array(ZoneSchema).default([]),
  coverages: z.array(CoverageSchema).default([]),
});
export type TerritoryData = z.infer<typeof TerritoryDataSchema>;

/**
 * Land a group or a person holds inside a polity without ruling it: a guild's quarter, a
 * family's estates, a faith's pilgrimage site. The strength is the tenure; terms go on each one.
 */
export const HOLDINGS_LAYER: Layer = {
  id: "holdings",
  name: "Landholdings",
  holderTypes: ["group", "person"],
  strengths: HOLDING_TENURES.map((t) => t.id),
  addsUp: true,
  inherits: true,
  exclusive: [],
  sort: 13,
};

const layer = (
  sort: number,
  id: string,
  name: string,
  holderTypes: string[],
  strengths: string[],
  opts: { addsUp?: boolean; inherits?: boolean; exclusive?: string[] } = {},
): Layer => ({
  id,
  name,
  holderTypes,
  strengths,
  addsUp: opts.addsUp ?? false,
  inherits: opts.inherits ?? true,
  exclusive: opts.exclusive ?? [],
  sort,
});

/** Layers every new world starts with. Worlds can rename, change, remove or add layers. */
export const DEFAULT_LAYERS: readonly Layer[] = [
  layer(
    1,
    "control",
    "Political control",
    ["polity"],
    ["direct", "through a subject", "occupied", "contested", "nominal"],
    { addsUp: true, exclusive: ["direct"] },
  ),
  layer(2, "claims", "Claims", ["polity", "person", "dynasty"], ["rightful", "claimed", "pretended"], {
    inherits: false,
  }),
  layer(3, "culture", "Culture", ["culture"], ["dominant", "major", "minor", "trace"], { addsUp: true }),
  layer(4, "religion", "Religion", ["religion"], ["state", "dominant", "major", "minor", "underground"], {
    addsUp: true,
  }),
  layer(
    5,
    "language",
    "Language",
    ["language"],
    ["official", "spoken by most", "spoken by some", "trade tongue"],
  ),
  layer(6, "biome", "Biome and climate", ["biome"], ["whole", "partial"], { addsUp: true }),
  layer(
    7,
    "life",
    "Species, flora and fauna",
    ["life"],
    ["native", "common", "introduced", "rare", "extinct here"],
  ),
  layer(8, "resources", "Resources", ["resource"], ["rich", "present", "depleted"], { inherits: false }),
  layer(9, "magic", "Magic", ["magic-tradition"], ["strong", "present", "weak", "dead zone"]),
  layer(
    10,
    "organizations",
    "Organizations",
    ["organization", "faction"],
    ["headquarters", "strong presence", "cell"],
    { inherits: false },
  ),
  layer(11, "danger", "Danger and order", [], ["safe", "lawless", "war zone", "plague"]),
  HOLDINGS_LAYER,
  layer(12, "knowledge", "Knowledge", ["culture", "polity"], ["known", "mapped", "rumoured", "unknown"]),
];

/** When a coverage holds: like a lasting relation between the place and the holder. */
export function coverageRange(
  c: Pick<Coverage, "valid">,
  place: TimeRange | null | undefined,
  holder: TimeRange | null | undefined,
): RelationHolding {
  return relationRange(c.valid, place, holder, "lasting");
}

/** What the checks need to know about an entry. */
export interface CoverageEntryInfo {
  type: string;
  title: string;
  time?: TimeRange | null;
}

export interface CoverageIssue {
  code:
    | "unknown-layer"
    | "unknown-entry"
    | "unknown-strength"
    | "wrong-holder-type"
    | "zone-elsewhere"
    | "outside-lifespan"
    | "over-100"
    | "exclusive-overlap"
    | "term-conflict"
    | "holding-outside-polity";
  /** The coverage concerned (the first of a group, for group problems). */
  coverage: string;
  /** Every coverage concerned. */
  coverages: string[];
  place: string;
  layer: string;
  message: string;
  /** For problems that hold at a date: the first moment it happens. */
  at?: number;
}

/**
 * Problems with coverages. Every one is a warning: nothing is refused because of them.
 * - shares above 100% on a layer that adds up;
 * - two holders with an exclusive strength (direct control) over the same whole area at once,
 *   unless one of them is disputed or has a share;
 * - typed dates that start before or end after the place or the holder exist;
 * - a holder whose type the layer does not take; a strength the layer does not have.
 */
export function checkCoverages(
  data: TerritoryData,
  info: (id: string) => CoverageEntryInfo | undefined,
  /** Is the entry of this type? Gets the entry's id too, for kinds held as picks (a Culture). */
  typeIsA: (type: string, ancestor: string, id?: string) => boolean,
): CoverageIssue[] {
  const issues: CoverageIssue[] = [];
  const layers = new Map(data.layers.map((l) => [l.id, l]));
  const zones = new Map(data.zones.map((z) => [z.id, z]));
  const title = (id: string) => info(id)?.title ?? id;
  const add = (
    c: Coverage,
    code: CoverageIssue["code"],
    message: string,
    more: Partial<CoverageIssue> = {},
  ) =>
    issues.push({
      code,
      coverage: c.id,
      coverages: [c.id],
      place: c.place,
      layer: c.layer,
      message,
      ...more,
    });

  for (const c of data.coverages) {
    const l = layers.get(c.layer);
    const place = info(c.place);
    const holder = info(c.holder);
    if (!l) {
      add(c, "unknown-layer", `No layer "${c.layer}"`);
      continue;
    }
    if (!place || !holder) {
      add(c, "unknown-entry", `${l.name}: no entry "${!place ? c.place : c.holder}"`);
      continue;
    }
    if (!l.strengths.includes(c.strength))
      add(c, "unknown-strength", `${l.name}: “${c.strength}” is not one of ${l.strengths.join(", ")}`);
    if (l.holderTypes.length && !l.holderTypes.some((t) => typeIsA(holder.type, t, c.holder)))
      add(
        c,
        "wrong-holder-type",
        `${l.name} takes ${l.holderTypes.join(", ")}, but ${holder.title} is not one`,
      );
    if (c.zone && zones.get(c.zone)?.place !== c.place)
      add(c, "zone-elsewhere", `${l.name}: the part named for ${place.title} belongs to another place`);
    for (const who of [place, holder]) {
      const life = who.time;
      if (!life || !c.valid) continue;
      if (c.valid.start !== null && life.start !== null && c.valid.start < life.start)
        add(
          c,
          "outside-lifespan",
          `${l.name}: ${holder.title} over ${place.title} starts before ${who.title} exists`,
          {
            at: c.valid.start,
          },
        );
      else if (c.valid.end !== null && life.end !== null && c.valid.end > life.end)
        add(
          c,
          "outside-lifespan",
          `${l.name}: ${holder.title} over ${place.title} ends after ${who.title} ends`,
          {
            at: life.end,
          },
        );
    }
  }

  // Group by layer and area (a place, or one zone of it) to check sums and exclusive strengths.
  const groups = new Map<string, Coverage[]>();
  for (const c of data.coverages) {
    if (!layers.has(c.layer) || !info(c.place) || !info(c.holder)) continue;
    const key = `${c.layer}\u0000${c.place}\u0000${c.zone ?? ""}`;
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const first = list[0] as Coverage;
    const l = layers.get(first.layer) as Layer;
    const ranges = list.map((c) => ({
      c,
      range: coverageRange(c, info(c.place)?.time, info(c.holder)?.time).range,
    }));
    // The sums and overlaps can only change where a coverage starts.
    const moments = [...new Set(ranges.map((r) => r.range.start ?? Number.MIN_SAFE_INTEGER))].sort(
      (a, b) => a - b,
    );
    const area = `${title(first.place)}${first.zone ? ` (${zones.get(first.zone)?.name ?? "a part"})` : ""}`;
    let sumDone = false;
    let exclusiveDone = false;
    for (const t of moments) {
      const live = ranges.filter((r) => isValidAt(r.range, t)).map((r) => r.c);
      if (l.addsUp && !sumDone) {
        const shared = live.filter((c) => c.share !== undefined);
        const total = shared.reduce((s, c) => s + (c.share ?? 0), 0);
        if (total > 100.0001) {
          sumDone = true;
          issues.push({
            code: "over-100",
            coverage: (shared[0] as Coverage).id,
            coverages: shared.map((c) => c.id),
            place: first.place,
            layer: l.id,
            at: t,
            message: `${l.name} on ${area} adds up to ${Math.round(total)}%: ${shared
              .map((c) => `${title(c.holder)} ${c.share}%`)
              .join(", ")}`,
          });
        }
      }
      if (l.exclusive.length && !exclusiveDone) {
        const whole = live.filter(
          (c) => l.exclusive.includes(c.strength) && c.share === undefined && c.certainty !== "disputed",
        );
        const holders = new Set(whole.map((c) => c.holder));
        if (holders.size > 1) {
          exclusiveDone = true;
          issues.push({
            code: "exclusive-overlap",
            coverage: (whole[0] as Coverage).id,
            coverages: whole.map((c) => c.id),
            place: first.place,
            layer: l.id,
            at: t,
            message: `${l.name}: ${[...holders].map(title).join(" and ")} both hold ${area} (${whole[0]?.strength}) at the same time. Give each a share, or mark one as disputed.`,
          });
        }
      }
    }
  }
  return issues;
}

/** Sort coverages strongest first (by the layer's order of strengths), then by share. */
export function byStrength(layer: Layer): (a: Coverage, b: Coverage) => number {
  const rank = (c: Coverage) => {
    const i = layer.strengths.indexOf(c.strength);
    return i === -1 ? layer.strengths.length : i;
  };
  return (a, b) => rank(a) - rank(b) || (b.share ?? 0) - (a.share ?? 0);
}
