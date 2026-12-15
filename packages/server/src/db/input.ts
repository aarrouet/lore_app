/** Shapes accepted by the API when creating or editing entries. Dates are text (see @lore/core dates). */
import { z } from "zod";
import {
  EndKindSchema,
  FieldValueSchema,
  IMPORTANCE_MAX,
  STATUSES,
  StartKindSchema,
  TRANSITION_KINDS,
} from "@lore/core";

const timeText = z.string().max(200);

export const EntryPatchSchema = z
  .object({
    type: z.string().min(1).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    summary: z.string().max(2000).optional(),
    body: z.unknown().optional(),
    importance: z.number().int().min(1).max(IMPORTANCE_MAX).optional(),
    status: z.enum(STATUSES).optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(100).optional(),
    /** Lifespan or date, e.g. "356 BC..323 BC". Empty text clears it. */
    time: timeText.optional(),
    /** "beginning": exists since the beginning, with no start date. */
    startKind: StartKindSchema.optional(),
    /** "still" existing, "unknown", ended "before" its end date, or a plain end "date". */
    endKind: EndKindSchema.optional(),
    aliases: z
      .array(z.object({ name: z.string().trim().min(1).max(300), time: timeText.optional() }).strict())
      .optional(),
    fields: z
      .array(
        z.object({ field: z.string().min(1), value: FieldValueSchema, time: timeText.optional() }).strict(),
      )
      .optional(),
    parents: z.array(z.object({ parent: z.string().min(1), time: timeText.optional() }).strict()).optional(),
    location: z.string().min(1).nullable().optional(),
    parentEvent: z.string().min(1).nullable().optional(),
  })
  .strict();
export type EntryPatch = z.infer<typeof EntryPatchSchema>;

export const EntryCreateSchema = EntryPatchSchema.extend({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,99}$/, "ids are lowercase letters, digits and dashes")
    .optional(),
  type: z.string().min(1),
  title: z.string().trim().min(1).max(300),
  /** A person's nature or a place's form, picked as the entry is made. */
  kind: z.string().min(1).optional(),
}).strict();
export type EntryCreate = z.infer<typeof EntryCreateSchema>;

/** The full editable state of an entry, as stored in revisions. */
export type EntryState = Required<Omit<EntryPatch, "body">> & { body: unknown };

export const RelationInputSchema = z
  .object({
    kind: z.string().min(1),
    from: z.string().min(1),
    to: z.string().min(1),
    role: z.string().max(200).optional(),
    note: z.string().max(2000).optional(),
    time: timeText.optional(),
  })
  .strict();
export type RelationInput = z.infer<typeof RelationInputSchema>;

const TransitionSideInputSchema = z
  .object({ entry: z.string().min(1), note: z.string().max(2000).optional() })
  .strict();

export const TransitionInputSchema = z
  .object({
    kind: z.enum(TRANSITION_KINDS),
    /** When it happened, such as "julian:843-08-10" or "1795". */
    date: z.string().trim().min(1).max(200),
    before: z.array(TransitionSideInputSchema).max(50),
    after: z.array(TransitionSideInputSchema).max(50),
    event: z.string().min(1).nullable().optional(),
    note: z.string().max(2000).optional(),
    /** Make the entries' own dates agree: ending entries end, new entries begin. */
    syncDates: z.boolean().default(true),
  })
  .strict();
export type TransitionInput = z.input<typeof TransitionInputSchema>;
