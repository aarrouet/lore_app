/**
 * What the start and the end of an entry mean, beyond a date.
 *
 * - start "date": begins at its start date (every in-world entry needs one, unless...)
 * - start "beginning": "since the beginning", earlier than any date the world holds
 * - end "date": ends at its end date
 * - end "still": "still existing", later than any date the world holds
 * - end "unknown": ended at a date nobody knows; behaves like "still" for the slider
 * - end "before": ended at an unknown date, no later than its end date ("died before 1250")
 *
 * In seconds, "beginning", "still" and "unknown" are all a missing bound (no limit), which is
 * what the time rule already does with null. The kinds keep the intent for display and checks.
 */
import { z } from "zod";

export const START_KINDS = ["date", "beginning"] as const;
export type StartKind = (typeof START_KINDS)[number];
export const END_KINDS = ["date", "still", "unknown", "before"] as const;
export type EndKind = (typeof END_KINDS)[number];
export const StartKindSchema = z.enum(START_KINDS);
export const EndKindSchema = z.enum(END_KINDS);

/** The end kind of an entry that does not say: an end date means "date", none means "still". */
export function defaultEndKind(hasEnd: boolean): EndKind {
  return hasEnd ? "date" : "still";
}

/**
 * Check a start and end kind against whether a date was typed. Returns a message for the user,
 * or null when the combination makes sense.
 */
export function boundsProblem(
  startKind: StartKind,
  endKind: EndKind,
  hasStart: boolean,
  hasEnd: boolean,
): string | null {
  if (startKind === "beginning" && hasStart)
    return "An entry that exists since the beginning has no start date: clear the start or untick the box.";
  if ((endKind === "date" || endKind === "before") && !hasEnd)
    return endKind === "before"
      ? "“Ended no later than” needs a date."
      : "Give an end date, or choose “still existing” or “unknown”.";
  if ((endKind === "still" || endKind === "unknown") && hasEnd)
    return endKind === "still"
      ? "Something still existing has no end date: clear it or choose another end."
      : "An unknown end has no end date: clear it, or choose “no later than”.";
  return null;
}
