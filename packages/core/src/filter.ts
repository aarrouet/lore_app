/**
 * The filter language shared by every module.
 *
 * A filter is a JSON tree. The same tree is stored in saved filters, sent to
 * the server, compiled to SQL there, and evaluated in memory by `WorldIndex`
 * (the reference implementation the SQL version is tested against).
 */
import { IMPORTANCE_MAX } from "./importance.js";
import { z } from "zod";

/** A moment in seconds, or "$t" for the shared time cursor. */
export const TimeRefSchema = z.union([z.number().int(), z.literal("$t")]);
export type TimeRef = z.infer<typeof TimeRefSchema>;

export type Filter =
  | { and: Filter[] }
  | { or: Filter[] }
  | { not: Filter }
  | { type: string[] }
  | { tags: { any?: string[]; all?: string[] } }
  | { inside: string; at?: TimeRef }
  | { existsAt: TimeRef }
  | { existsBetween: [TimeRef, TimeRef] }
  | { importance: { gte?: number; lte?: number } }
  | { related: { to: string; kind?: string; at?: TimeRef } }
  | { status: string[] }
  | { text: string }
  /** Places covered by a holder on a layer (inherited coverages count). */
  | { coveredBy: { holder: string; layer?: string; strength?: string[]; at?: TimeRef } }
  /** Holders covering a place on a layer (inherited coverages count). */
  | { covers: { place: string; layer?: string; at?: TimeRef } }
  /** Entries with any of these blocks picked at the date (a tradition, a tenet, a trait). */
  | { hasBlock: { blocks: string[]; at?: TimeRef } }
  /** Rulers of a polity (in a reign at the date). */
  | { rules: { polity: string; at?: TimeRef } }
  /** Polities under an overlord at the date, directly or through other subjects. */
  | { subjectOf: { overlord: string; kind?: string[]; at?: TimeRef } }
  /** Members of a polity at the date, optionally with given standings. */
  | { memberOf: { polity: string; standing?: string[]; at?: TimeRef } };

export const FilterSchema: z.ZodType<Filter> = z.lazy(() =>
  z.union([
    z.object({ and: z.array(FilterSchema) }).strict(),
    z.object({ or: z.array(FilterSchema) }).strict(),
    z.object({ not: FilterSchema }).strict(),
    z.object({ type: z.array(z.string().min(1)).min(1) }).strict(),
    z
      .object({
        tags: z
          .object({ any: z.array(z.string()).optional(), all: z.array(z.string()).optional() })
          .strict()
          .refine((v) => v.any !== undefined || v.all !== undefined, "tags needs `any` or `all`"),
      })
      .strict(),
    z.object({ inside: z.string().min(1), at: TimeRefSchema.optional() }).strict(),
    z.object({ existsAt: TimeRefSchema }).strict(),
    z.object({ existsBetween: z.tuple([TimeRefSchema, TimeRefSchema]) }).strict(),
    z
      .object({
        importance: z
          .object({
            gte: z.number().int().min(1).max(IMPORTANCE_MAX).optional(),
            lte: z.number().int().min(1).max(IMPORTANCE_MAX).optional(),
          })
          .strict(),
      })
      .strict(),
    z
      .object({
        related: z
          .object({ to: z.string().min(1), kind: z.string().optional(), at: TimeRefSchema.optional() })
          .strict(),
      })
      .strict(),
    z.object({ status: z.array(z.string()).min(1) }).strict(),
    z.object({ text: z.string().min(1) }).strict(),
    z
      .object({
        coveredBy: z
          .object({
            holder: z.string().min(1),
            layer: z.string().optional(),
            strength: z.array(z.string()).optional(),
            at: TimeRefSchema.optional(),
          })
          .strict(),
      })
      .strict(),
    z
      .object({
        covers: z
          .object({ place: z.string().min(1), layer: z.string().optional(), at: TimeRefSchema.optional() })
          .strict(),
      })
      .strict(),
    z
      .object({
        hasBlock: z
          .object({ blocks: z.array(z.string().min(1)).min(1), at: TimeRefSchema.optional() })
          .strict(),
      })
      .strict(),
    z
      .object({ rules: z.object({ polity: z.string().min(1), at: TimeRefSchema.optional() }).strict() })
      .strict(),
    z
      .object({
        subjectOf: z
          .object({
            overlord: z.string().min(1),
            kind: z.array(z.string()).optional(),
            at: TimeRefSchema.optional(),
          })
          .strict(),
      })
      .strict(),
    z
      .object({
        memberOf: z
          .object({
            polity: z.string().min(1),
            standing: z.array(z.string()).optional(),
            at: TimeRefSchema.optional(),
          })
          .strict(),
      })
      .strict(),
  ]),
);

/** The empty filter: matches everything. */
export const MATCH_ALL: Filter = { and: [] };

export function parseFilter(value: unknown): Filter {
  return FilterSchema.parse(value);
}

export function resolveTimeRef(ref: TimeRef | undefined, t: number): number {
  return ref === undefined || ref === "$t" ? t : ref;
}

/** Serialize for URLs and saved filters (stable key order is not required). */
export function encodeFilter(filter: Filter): string {
  return encodeURIComponent(JSON.stringify(filter));
}

export function decodeFilter(text: string): Filter {
  return parseFilter(JSON.parse(decodeURIComponent(text)));
}
