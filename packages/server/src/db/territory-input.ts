/** Shapes the API accepts for layers, zones and coverages. Dates are text, as elsewhere. */
import { z } from "zod";
import { CERTAINTIES } from "@lore/core";

const id = z.string().min(1);
const words = z.string().trim().min(1).max(80);

export const LayerInputSchema = z
  .object({
    /** Only when creating; derived from the name when left out. */
    id: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,59}$/, "layer ids are lowercase letters, digits and dashes")
      .optional(),
    name: z.string().trim().min(1).max(120),
    holderTypes: z.array(id).max(30).default([]),
    strengths: z.array(words).min(1).max(20),
    addsUp: z.boolean().default(false),
    inherits: z.boolean().default(true),
    exclusive: z.array(words).max(20).default([]),
    sort: z.number().int().optional(),
  })
  .strict();
export type LayerInput = z.input<typeof LayerInputSchema>;

export const ZoneInputSchema = z
  .object({
    place: id,
    name: z.string().trim().min(1).max(200),
    note: z.string().max(4000).optional(),
  })
  .strict();
export type ZoneInput = z.input<typeof ZoneInputSchema>;

/** Turn a zone into a place of its own, inside the zone's place. */
export const PromoteZoneSchema = z
  .object({
    type: id,
    /** The new place's form (Settlement, District...). */
    kind: z.string().min(1).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    /** The new place's dates; by default those of the place it sits in. */
    time: z.string().max(200).optional(),
  })
  .strict();
export type PromoteZoneInput = z.input<typeof PromoteZoneSchema>;

export const CoverageInputSchema = z
  .object({
    layer: id,
    place: id,
    /** A zone of the place, or a new zone by name. */
    zone: id.nullable().optional(),
    newZone: z.string().trim().min(1).max(200).optional(),
    holder: id,
    strength: words,
    share: z.number().min(0).max(100).nullable().optional(),
    certainty: z.enum(CERTAINTIES).default("certain"),
    note: z.string().max(4000).optional(),
    /** A landholding's rights and duties (HOLDING_TERMS ids). */
    terms: z.array(z.string().min(1)).max(40).optional(),
    /** When it held, e.g. "1541..1699". Empty: as long as both the place and the holder exist. */
    time: z.string().max(200).optional(),
  })
  .strict();
export type CoverageInput = z.input<typeof CoverageInputSchema>;
