/**
 * The time rule used everywhere: something is valid at t when
 * start <= t < end, where a missing bound means "no limit".
 */
import { z } from "zod";

export const TimeRangeSchema = z.object({
  start: z.number().int().nullable(),
  end: z.number().int().nullable(),
});
export type TimeRange = z.infer<typeof TimeRangeSchema>;

export const ALWAYS: TimeRange = { start: null, end: null };

export function isValidAt(range: TimeRange | null | undefined, t: number): boolean {
  if (!range) return true;
  return (range.start === null || range.start <= t) && (range.end === null || range.end > t);
}

/** True when `range` shares at least one second with [from, to). */
export function overlaps(range: TimeRange | null | undefined, from: number, to: number): boolean {
  if (!range) return true;
  return (range.start === null || range.start < to) && (range.end === null || range.end > from);
}

/** True when `outer` fully contains `inner`. */
export function containsRange(outer: TimeRange | null | undefined, inner: TimeRange): boolean {
  if (!outer) return true;
  const startOk = outer.start === null || (inner.start !== null && inner.start >= outer.start);
  const endOk = outer.end === null || (inner.end !== null && inner.end <= outer.end);
  return startOk && endOk;
}
