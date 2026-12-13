/** Shapes the API accepts for family, partners, bonds and roles. Dates are text, as elsewhere. */
import { z } from "zod";
import {
  AttitudeSchema,
  BOND_LAYERS,
  GENDERS,
  KNOWLEDGE,
  LEGITIMACY,
  PARENT_KINDS,
  PARTNER_ARRANGEMENTS,
  PARTNER_END_REASONS,
  PARTNER_FORMS,
  SEPARATIONS,
} from "@lore/core";

const timeText = z.string().max(200);
const note = z.string().max(4000);
const id = z.string().min(1);

/** A phase as typed: `from` is a date ("1205", "c.1440"), or empty for "from the start". */
const phaseInput = <T extends z.ZodTypeAny>(value: T) =>
  z.object({ from: timeText.optional(), value }).strict();

export const OverrideInputSchema = z
  .object({ fromA: AttitudeSchema.optional(), fromB: AttitudeSchema.optional() })
  .strict();

export const ParentageInputSchema = z
  .object({
    child: id,
    /** A person, or an unnamed parent placeholder: exactly one. */
    parent: id.optional(),
    unnamed: id.optional(),
    kind: z.enum(PARENT_KINDS).default("biological"),
    legitimacy: z
      .array(phaseInput(z.enum(LEGITIMACY)))
      .max(20)
      .default([]),
    separation: z
      .object({ kind: z.enum(SEPARATIONS), date: timeText.optional(), event: id.optional() })
      .strict()
      .nullable()
      .optional(),
    knowledge: z.enum(KNOWLEDGE).default("known"),
    note: note.optional(),
    /** For adoptive, raised-by and guardian links: when it held, e.g. "1201..1215". */
    time: timeText.optional(),
    override: OverrideInputSchema.optional(),
  })
  .strict();
export type ParentageInput = z.input<typeof ParentageInputSchema>;

export const PartnershipInputSchema = z
  .object({
    a: id,
    b: id,
    forms: z
      .array(phaseInput(z.enum(PARTNER_FORMS)))
      .min(1)
      .max(20),
    arrangement: z.enum(PARTNER_ARRANGEMENTS).nullable().optional(),
    endReason: z.enum(PARTNER_END_REASONS).nullable().optional(),
    recognisedBy: z.enum(["both", "a", "b"]).default("both"),
    event: id.nullable().optional(),
    knowledge: z.enum(KNOWLEDGE).default("known"),
    note: note.optional(),
    time: timeText.optional(),
    override: OverrideInputSchema.optional(),
  })
  .strict();
export type PartnershipInput = z.input<typeof PartnershipInputSchema>;

export const BondPhaseInputSchema = z
  .object({
    layer: z.enum(BOND_LAYERS),
    /** "ab": a toward b, "ba": b toward a; "both" for the informal line. */
    dir: z.enum(["ab", "ba", "both"]),
    from: timeText.optional(),
    attitude: AttitudeSchema.nullable().optional(),
    labels: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    holder: z.enum(["both", "a", "b"]).optional(),
    event: id.nullable().optional(),
    note: note.optional(),
  })
  .strict();
export type BondPhaseInput = z.input<typeof BondPhaseInputSchema>;

export const BondInputSchema = z
  .object({
    a: id,
    b: id,
    note: note.optional(),
    twin: z.enum(["identical", "fraternal"]).nullable().optional(),
    phases: z.array(BondPhaseInputSchema).max(500).default([]),
    cohabitations: z
      .array(
        z
          .object({ time: timeText.optional(), place: id.nullable().optional(), note: note.optional() })
          .strict(),
      )
      .max(100)
      .default([]),
  })
  .strict();
export type BondInput = z.input<typeof BondInputSchema>;

export const RoleInputSchema = z
  .object({
    kind: z.string().min(1),
    holder: id,
    other: id,
    note: note.optional(),
    time: timeText.optional(),
    override: OverrideInputSchema.optional(),
  })
  .strict();
export type RoleInput = z.input<typeof RoleInputSchema>;

export const UnnamedInputSchema = z
  .object({ label: z.string().trim().min(1).max(200), gender: z.enum(GENDERS).nullable().optional() })
  .strict();

/** Create a parent, child or sibling from a person's page. */
export const RelativeInputSchema = z
  .object({
    relation: z.enum(["parent", "child", "sibling"]),
    title: z.string().trim().min(1).max(300),
    gender: z.enum(GENDERS).optional(),
    /** Approximate birth date, e.g. "c.1155". */
    birth: z.string().trim().min(1).max(200),
    /** For a parent or child: the kind of the new parentage. */
    parentKind: z.enum(PARENT_KINDS).default("biological"),
    /** For a sibling: which of the person's parentages to copy (all by default). */
    siblingParents: z.array(id).optional(),
    /** Affiliations to copy: keep as they are, or clip to the new person's life. */
    copy: z
      .array(z.object({ key: z.string().min(1), mode: z.enum(["keep", "clip"]) }).strict())
      .max(200)
      .default([]),
  })
  .strict();
export type RelativeInput = z.input<typeof RelativeInputSchema>;
