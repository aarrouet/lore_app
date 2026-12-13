/**
 * Transitions: how political entities, organisations and other groups end and begin.
 *
 * A transition happens at one date and links the entries on its "before" side to those on
 * its "after" side. Its kind says who ends, who begins and who carries on:
 *
 * | kind        | before        | after              | old entry                 |
 * |-------------|---------------|--------------------|---------------------------|
 * | split       | 1             | 2+ new             | ends, nobody continues it |
 * | breakaway   | 1             | 1+ new             | carries on, smaller       |
 * | absorption  | 1+            | 1 existing         | ends; the absorber goes on|
 * | merger      | 2+            | 1 new              | all end                   |
 * | succession  | 1             | 1 new              | ends, replaced            |
 * | partition   | 1             | 2+ existing        | ends; its land is shared  |
 * | dissolution | 1             | none               | ends with no successor    |
 * | syncretism  | 2+            | 1 new              | all carry on              |
 *
 * Faiths use the same kinds: a heresy or a sect is a breakaway (the parent faith carries on), a
 * reformation is a succession, a schism that leaves no continuing side is a split, and a faith
 * that blends two or more others without ending them is a syncretism.
 */
import { z } from "zod";
import { type DateSpan, DateSpanSchema } from "./dates.js";
import { type TimeRange, TimeRangeSchema } from "./time.js";

export const TRANSITION_KINDS = [
  "split",
  "breakaway",
  "absorption",
  "merger",
  "succession",
  "partition",
  "dissolution",
  "syncretism",
] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];

export const TransitionSideSchema = z.object({
  entry: z.string().min(1),
  note: z.string().optional(),
});
export type TransitionSide = z.infer<typeof TransitionSideSchema>;

export const TransitionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(TRANSITION_KINDS),
  /** The date it happened, as a range: a day, a month or a year. The moment is its start. */
  valid: TimeRangeSchema,
  span: DateSpanSchema.optional(),
  before: z.array(TransitionSideSchema),
  after: z.array(TransitionSideSchema),
  /** The event behind it, such as a treaty. */
  event: z.string().optional(),
  note: z.string().optional(),
});
export type Transition = z.infer<typeof TransitionSchema>;

interface Rule {
  /** One line for the form. */
  explain: string;
  before: [min: number, max: number];
  after: [min: number, max: number];
  /** The before side ends at the date (otherwise it carries on). */
  beforeEnds: boolean;
  /** The after side begins at the date (otherwise it already existed and carries on). */
  afterBegins: boolean;
}

const MANY = Number.POSITIVE_INFINITY;

export const TRANSITION_RULES: Record<TransitionKind, Rule> = {
  split: {
    explain: "One entry ends and two or more new ones take its place; none of them continues it.",
    before: [1, 1],
    after: [2, MANY],
    beforeEnds: true,
    afterBegins: true,
  },
  breakaway: {
    explain: "New entries break away from one that carries on, smaller.",
    before: [1, 1],
    after: [1, MANY],
    beforeEnds: false,
    afterBegins: true,
  },
  absorption: {
    explain: "One or more entries end, absorbed by one that already exists and carries on.",
    before: [1, MANY],
    after: [1, 1],
    beforeEnds: true,
    afterBegins: false,
  },
  merger: {
    explain: "Two or more entries end and fuse into one new entry.",
    before: [2, MANY],
    after: [1, 1],
    beforeEnds: true,
    afterBegins: true,
  },
  succession: {
    explain: "One entry ends and a new one takes its place.",
    before: [1, 1],
    after: [1, 1],
    beforeEnds: true,
    afterBegins: true,
  },
  partition: {
    explain: "One entry ends and is shared among two or more that already exist.",
    before: [1, 1],
    after: [2, MANY],
    beforeEnds: true,
    afterBegins: false,
  },
  dissolution: {
    explain: "One entry ends with no successor.",
    before: [1, 1],
    after: [0, 0],
    beforeEnds: true,
    afterBegins: false,
  },
  syncretism: {
    explain: "A new entry blends two or more others, which all carry on.",
    before: [2, MANY],
    after: [1, 1],
    beforeEnds: false,
    afterBegins: true,
  },
};

/** What a check needs to know about an entry. */
export interface TransitionEntryInfo {
  time?: TimeRange;
  timeStart?: DateSpan;
  timeEnd?: DateSpan;
}

export interface TransitionIssue {
  code:
    | "side-count"
    | "same-entry-both-sides"
    | "should-end"
    | "should-begin"
    | "should-continue"
    | "already-existed"
    | "unknown-entry";
  entry?: string;
  message: string;
}

/** The moment a transition happens: the start of its date. */
export function transitionMoment(t: Pick<Transition, "valid">): number {
  if (t.valid.start === null) throw new RangeError("A transition needs a date");
  return t.valid.start;
}

const exists = (r: TimeRange | undefined, at: number) =>
  (r?.start == null || r.start <= at) && (r?.end == null || r.end > at);

/**
 * Check that the entries' own dates agree with the transition. Dates are compared loosely
 * enough that "ended in 1806" agrees with a transition on 6 August 1806, and an end typed as
 * the day before or the day of the transition both count.
 */
export function checkTransition(
  t: Transition,
  info: (id: string) => TransitionEntryInfo | undefined,
  names: (id: string) => string = (id) => id,
): TransitionIssue[] {
  const rule = TRANSITION_RULES[t.kind];
  const issues: TransitionIssue[] = [];
  const count = (side: "before" | "after", [min, max]: [number, number]) => {
    const n = t[side].length;
    if (n < min || n > max) {
      const want = min === max ? `${min}` : max === MANY ? `at least ${min}` : `${min} to ${max}`;
      issues.push({
        code: "side-count",
        message: `A ${t.kind} needs ${want} ${side === "before" ? "entry before" : "entries after"}, not ${n}.`,
      });
    }
  };
  count("before", rule.before);
  count("after", rule.after);
  const beforeIds = new Set(t.before.map((s) => s.entry));
  for (const s of t.after)
    if (beforeIds.has(s.entry))
      issues.push({
        code: "same-entry-both-sides",
        entry: s.entry,
        message: `${names(s.entry)} cannot be on both sides.`,
      });
  if (t.valid.start === null) return issues;
  const m = t.valid.start;
  const until = t.valid.end ?? m;

  const endsHere = (e: TransitionEntryInfo) => {
    const end = e.time?.end;
    if (end == null) return false;
    if (end >= m && end <= until) return true;
    const typed = e.timeEnd;
    return typed !== undefined && typed.start <= m && m <= typed.end;
  };
  const beginsHere = (e: TransitionEntryInfo) => {
    const start = e.time?.start;
    if (start == null) return false;
    if (start >= m && start < Math.max(until, m + 1)) return true;
    const typed = e.timeStart;
    return typed !== undefined && typed.start <= m && m < typed.end;
  };
  const carriesOn = (e: TransitionEntryInfo) => exists(e.time, m - 1) && exists(e.time, m);

  for (const s of t.before) {
    const e = info(s.entry);
    if (!e) {
      issues.push({ code: "unknown-entry", entry: s.entry, message: `No entry "${s.entry}".` });
      continue;
    }
    if (rule.beforeEnds && !endsHere(e))
      issues.push({
        code: "should-end",
        entry: s.entry,
        message: `${names(s.entry)} should end at this date.`,
      });
    if (!rule.beforeEnds && !carriesOn(e))
      issues.push({
        code: "should-continue",
        entry: s.entry,
        message: `${names(s.entry)} should exist before and after this date.`,
      });
  }
  for (const s of t.after) {
    const e = info(s.entry);
    if (!e) {
      issues.push({ code: "unknown-entry", entry: s.entry, message: `No entry "${s.entry}".` });
      continue;
    }
    if (rule.afterBegins && !beginsHere(e))
      issues.push({
        code: "should-begin",
        entry: s.entry,
        message: `${names(s.entry)} should begin at this date.`,
      });
    if (!rule.afterBegins && !carriesOn(e))
      issues.push({
        code: "should-continue",
        entry: s.entry,
        message: `${names(s.entry)} should already exist and carry on after this date.`,
      });
  }
  return issues;
}

/** How each side of an entry's transitions reads on its page. */
export type TransitionRole = "origin" | "fate" | "lost" | "gained";

/** What a transition means for one entry in it, or undefined if the entry is not in it. */
export function transitionRole(t: Transition, entry: string): TransitionRole | undefined {
  const rule = TRANSITION_RULES[t.kind];
  if (t.before.some((s) => s.entry === entry)) return rule.beforeEnds ? "fate" : "lost";
  if (t.after.some((s) => s.entry === entry)) return rule.afterBegins ? "origin" : "gained";
  return undefined;
}

/**
 * Entries before one (through its origins) and after it (through its fates), nearest first.
 * transitionsOf gives the transitions an entry is part of.
 */
export function lineageOf(
  id: string,
  transitionsOf: (id: string) => Transition[],
  maxSteps = 20,
): { predecessors: string[]; successors: string[] } {
  const find = (entry: string, role: TransitionRole) =>
    transitionsOf(entry).find((t) => transitionRole(t, entry) === role);
  const walk = (next: (x: string) => string[]) => {
    const out: string[] = [];
    const seen = new Set([id]);
    let frontier = [id];
    for (let step = 0; step < maxSteps && frontier.length; step++) {
      const level = frontier.flatMap(next).filter((x) => !seen.has(x));
      for (const x of level) seen.add(x);
      out.push(...level);
      frontier = level;
    }
    return out;
  };
  return {
    predecessors: walk((x) => find(x, "origin")?.before.map((s) => s.entry) ?? []),
    successors: walk((x) => find(x, "fate")?.after.map((s) => s.entry) ?? []),
  };
}
