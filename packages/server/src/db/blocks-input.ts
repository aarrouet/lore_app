/** Shapes the API accepts for blocks, picks, presets and copies. Dates are text. */
import { z } from "zod";

const id = z.string().min(1);

export const BlockInputSchema = z
  .object({
    /** Only when creating; derived from the name when left out. */
    id: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,59}$/, "block ids are lowercase letters, digits and dashes")
      .optional(),
    name: z.string().trim().min(1).max(120),
    meaning: z.string().max(1000).default(""),
    slot: id,
    kind: z.string().trim().max(60).optional(),
    requires: z.string().trim().max(300).optional(),
    incompatible: z.array(id).max(50).default([]),
    opposite: id.nullable().optional(),
    rule: z.string().max(60).nullable().optional(),
    page: id.nullable().optional(),
    hidden: z.boolean().default(false),
    /** The entry that defines this option (a faith's clergy ranks). */
    owner: id.nullable().optional(),
  })
  .strict();
export type BlockInput = z.input<typeof BlockInputSchema>;

export const PickInputSchema = z
  .object({
    entry: id,
    block: id,
    /** Defaults to the block's own slot. */
    slot: id.optional(),
    note: z.string().max(4000).optional(),
    /** One of the slot's levels (a skill's tier, an ambition's status). */
    level: z.string().max(60).optional(),
    /** When it held, e.g. "..1310". Empty: always, while the entry exists. */
    time: z.string().max(200).optional(),
  })
  .strict();
export type PickInput = z.input<typeof PickInputSchema>;

export const ApplyPresetSchema = z.object({ preset: id, time: z.string().max(200).optional() }).strict();
export type ApplyPresetInput = z.input<typeof ApplyPresetSchema>;

/** Copy the picks of another entry ("new faith from..."): those it has at `at`, or all. */
export const CopyPicksSchema = z
  .object({ from: id, at: z.number().int().optional(), time: z.string().max(200).optional() })
  .strict();
export type CopyPicksInput = z.input<typeof CopyPicksSchema>;
