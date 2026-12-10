/**
 * When a relation holds.
 *
 * A relation may have its own start and end. When the start is missing it begins when the
 * later of its two entries begins; a typed start earlier than that is moved later too. When
 * the end is missing it depends on the kind:
 * - permanent kinds (parent of, born in…) never end: Charlemagne stays Pepin's son;
 * - lasting kinds (friend of, ruler of…) end when the first of the two entries ends.
 * A typed end can stop a relation earlier, and for permanent kinds it is the only end.
 */
import type { TimeRange } from "./time.js";
import { isValidAt } from "./time.js";

export const PERSISTENCES = ["permanent", "lasting"] as const;
export type Persistence = (typeof PERSISTENCES)[number];

/** Which date decided each bound, so callers can show the date as it was typed. */
export type BoundSource = "relation" | "from" | "to" | null;

export interface RelationHolding {
  range: TimeRange;
  startSource: BoundSource;
  endSource: BoundSource;
}

export function relationRange(
  relation: TimeRange | null | undefined,
  from: TimeRange | null | undefined,
  to: TimeRange | null | undefined,
  persistence: Persistence,
): RelationHolding {
  const starts: { at: number; source: BoundSource }[] = [];
  if (relation?.start != null) starts.push({ at: relation.start, source: "relation" });
  if (from?.start != null) starts.push({ at: from.start, source: "from" });
  if (to?.start != null) starts.push({ at: to.start, source: "to" });
  // Latest start wins; on a tie, the relation's own date is the one to show.
  const start = starts.reduce<(typeof starts)[number] | null>(
    (best, s) => (best === null || s.at > best.at ? s : best),
    null,
  );

  let end: { at: number; source: BoundSource } | null = null;
  if (relation?.end != null) end = { at: relation.end, source: "relation" };
  if (persistence === "lasting") {
    for (const [r, source] of [
      [from, "from"],
      [to, "to"],
    ] as const) {
      if (r?.end != null && (end === null || r.end < end.at)) end = { at: r.end, source };
    }
  }

  if (start && end && start.at >= end.at) {
    // The dates never overlap (a posthumous adoption, say): keep the relation's own dates.
    return {
      range: { start: relation?.start ?? null, end: relation?.end ?? null },
      startSource: relation?.start != null ? "relation" : null,
      endSource: relation?.end != null ? "relation" : null,
    };
  }
  return {
    range: { start: start?.at ?? null, end: end?.at ?? null },
    startSource: start?.source ?? null,
    endSource: end?.source ?? null,
  };
}

export function relationHoldsAt(
  t: number,
  relation: TimeRange | null | undefined,
  from: TimeRange | null | undefined,
  to: TimeRange | null | undefined,
  persistence: Persistence,
): boolean {
  return isValidAt(relationRange(relation, from, to, persistence).range, t);
}
