/**
 * Dates as spans with a precision.
 *
 * Lore dates are often vague ("1574", "around 1440"), so a stored date is a
 * span [start, end) in seconds plus the precision it was written with.
 */
import { z } from "zod";
import {
  type CompiledCalendar,
  type DateParts,
  type YearStyle,
  formatYear,
  fromCalendarDate,
  monthLength,
  toCalendarDate,
  yearFromBC,
} from "./calendar.js";
import type { TimeRange } from "./time.js";

export const PRECISIONS = ["year", "month", "day", "hour", "minute", "second"] as const;
export const PrecisionSchema = z.enum(PRECISIONS);
export type Precision = z.infer<typeof PrecisionSchema>;

export const DatePartsSchema = z.object({
  year: z.number().int(),
  month: z.number().int().optional(),
  day: z.number().int().optional(),
  hour: z.number().int().optional(),
  minute: z.number().int().optional(),
  second: z.number().int().optional(),
});

export const DateSpanSchema = z
  .object({
    /** First second covered. */
    start: z.number().int(),
    /** First second after the span. */
    end: z.number().int(),
    precision: PrecisionSchema,
    /** Calendar the date was typed in; used to display it the same way. */
    calendarId: z.string().min(1),
    /** The parts as typed, so a date can be re-encoded if its calendar changes. */
    entered: DatePartsSchema,
    circa: z.boolean().default(false),
  })
  .refine((s) => s.end > s.start, { message: "A date span must end after it starts" });
export type DateSpan = z.infer<typeof DateSpanSchema>;

/** The typed dates behind a TimeRange, kept for display and re-encoding. */
export const RangeSpansSchema = z.object({
  start: DateSpanSchema.nullable(),
  end: DateSpanSchema.nullable(),
});
export type RangeSpans = z.infer<typeof RangeSpansSchema>;

/** The precision implied by which parts are present. */
export function precisionOf(parts: DateParts): Precision {
  if (parts.second !== undefined) return "second";
  if (parts.minute !== undefined) return "minute";
  if (parts.hour !== undefined) return "hour";
  if (parts.day !== undefined) return "day";
  if (parts.month !== undefined) return "month";
  return "year";
}

/** Start of the next unit after `parts` at its own precision (exclusive end of the span). */
function nextUnitStart(parts: DateParts, precision: Precision, cal: CompiledCalendar): number {
  const start = fromCalendarDate(parts, cal);
  switch (precision) {
    case "year":
      return fromCalendarDate({ year: parts.year + 1 }, cal);
    case "month": {
      const month = parts.month as number;
      return month < cal.monthDays.length
        ? fromCalendarDate({ year: parts.year, month: month + 1 }, cal)
        : fromCalendarDate({ year: parts.year + 1 }, cal);
    }
    case "day":
      return start + 86_400;
    case "hour":
      return start + 3_600;
    case "minute":
      return start + 60;
    case "second":
      return start + 1;
  }
}

/** Build a span from typed parts. Precision follows the most precise part given. */
export function spanFromParts(
  parts: DateParts,
  cal: CompiledCalendar,
  options: { circa?: boolean } = {},
): DateSpan {
  const order = ["month", "day", "hour", "minute", "second"] as const;
  let missing = false;
  for (const key of order) {
    if (parts[key] === undefined) missing = true;
    else if (missing) throw new RangeError(`A date with a ${key} also needs every larger unit`);
  }
  const precision = precisionOf(parts);
  const start = fromCalendarDate(parts, cal);
  const entered: DateParts = { year: parts.year };
  for (const key of order) if (parts[key] !== undefined) entered[key] = parts[key];
  return {
    start,
    end: nextUnitStart(parts, precision, cal),
    precision,
    calendarId: cal.def.id,
    entered,
    circa: options.circa ?? false,
  };
}

/** Recompute a span from its typed parts, for example after its calendar was edited. */
export function reencodeSpan(span: DateSpan, cal: CompiledCalendar): DateSpan {
  return spanFromParts(span.entered, cal, { circa: span.circa });
}

/* ------------------------------------------------------------------ */
/* Text format used by fixtures, imports and the date input box.       */
/*                                                                     */
/*   1574              year                                            */
/*   1574-05-30        day                                             */
/*   1574-01-01T10:30  minute  (a space also works instead of T)       */
/*   -400              astronomical year -400 (= 401 BC)               */
/*   44-03-15 BC       15 March 44 BC (= astronomical -43)             */
/*   c.1440            circa                                           */
/*   julian:1453-05-29 typed in the calendar with id "julian"          */
/*   1618..1648        range; either side may be empty: "1707.."       */
/* ------------------------------------------------------------------ */

const DATE_RE = /^(-?\d+)(?:-(\d{1,2})(?:-(\d{1,2})(?:[T ](\d{1,2})(?::(\d{2})(?::(\d{2}))?)?)?)?)?$/;

export interface DateTextContext {
  calendars: ReadonlyMap<string, CompiledCalendar>;
  defaultCalendarId: string;
}

function getCalendar(ctx: DateTextContext, id: string): CompiledCalendar {
  const cal = ctx.calendars.get(id);
  if (!cal) throw new RangeError(`Unknown calendar "${id}"`);
  return cal;
}

export function parseDate(text: string, ctx: DateTextContext): DateSpan {
  let rest = text.trim();
  let circa = false;
  let calendarId = ctx.defaultCalendarId;
  let bc = false;

  const calMatch = /^([a-z][\w-]*):/i.exec(rest);
  if (calMatch) {
    calendarId = calMatch[1] as string;
    rest = rest.slice(calMatch[0].length).trim();
  }
  if (/^c\.\s*/i.test(rest)) {
    circa = true;
    rest = rest.replace(/^c\.\s*/i, "");
  }
  if (/\s+BC$/i.test(rest)) {
    bc = true;
    rest = rest.replace(/\s+BC$/i, "");
  } else {
    rest = rest.replace(/\s+AD$/i, "");
  }

  const m = DATE_RE.exec(rest);
  if (!m) throw new SyntaxError(`Cannot read the date "${text}"`);
  let year = Number(m[1]);
  if (bc) {
    if (year < 1) throw new RangeError(`"${text}": BC years start at 1`);
    year = yearFromBC(year);
  }
  const parts: DateParts = { year };
  const keys = ["month", "day", "hour", "minute", "second"] as const;
  keys.forEach((key, i) => {
    const v = m[i + 2];
    if (v !== undefined) parts[key] = Number(v);
  });
  return spanFromParts(parts, getCalendar(ctx, calendarId), { circa });
}

export interface ParsedRange {
  start: DateSpan | null;
  end: DateSpan | null;
  /** Seconds: from the start of the first date to the end of the last one. */
  range: TimeRange;
}

/** "1618..1648", "1707..", "..146 BC" or a single date (which covers its own span). */
export function parseRange(text: string, ctx: DateTextContext): ParsedRange {
  const idx = text.indexOf("..");
  if (idx === -1) {
    const span = parseDate(text, ctx);
    return { start: span, end: span, range: { start: span.start, end: span.end } };
  }
  const left = text.slice(0, idx).trim();
  const right = text.slice(idx + 2).trim();
  const start = left ? parseDate(left, ctx) : null;
  const end = right ? parseDate(right, ctx) : null;
  const range: TimeRange = { start: start?.start ?? null, end: end?.end ?? null };
  if (range.start !== null && range.end !== null && range.end <= range.start) {
    throw new RangeError(`"${text}" ends before it starts`);
  }
  return { start, end, range };
}

/* ------------------------------------------------------------------ */
/* Display                                                             */
/* ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, "0");

export function formatInstant(
  seconds: number,
  cal: CompiledCalendar,
  precision: Precision = "day",
  yearStyle: YearStyle = "astronomical",
): string {
  const d = toCalendarDate(seconds, cal);
  const year = formatYear(d.year, yearStyle);
  const monthName = cal.def.months[d.month - 1]?.name ?? String(d.month);
  switch (precision) {
    case "year":
      return year;
    case "month":
      return `${monthName} ${year}`;
    case "day":
      return `${d.day} ${monthName} ${year}`;
    case "hour":
      return `${d.day} ${monthName} ${year}, ${pad(d.hour)}:00`;
    case "minute":
      return `${d.day} ${monthName} ${year}, ${pad(d.hour)}:${pad(d.minute)}`;
    case "second":
      return `${d.day} ${monthName} ${year}, ${pad(d.hour)}:${pad(d.minute)}:${pad(d.second)}`;
  }
}

/** Show a span the way it was typed, in its own calendar unless another is given. */
export function formatSpan(
  span: DateSpan,
  ctx: { calendars: ReadonlyMap<string, CompiledCalendar> },
  options: { calendarId?: string; yearStyle?: YearStyle } = {},
): string {
  const cal = ctx.calendars.get(options.calendarId ?? span.calendarId);
  if (!cal) throw new RangeError(`Unknown calendar "${options.calendarId ?? span.calendarId}"`);
  const text = formatInstant(span.start, cal, span.precision, options.yearStyle);
  return span.circa ? `c. ${text}` : text;
}

/** Days in the month of a date, handy for date pickers. */
export function daysInMonth(cal: CompiledCalendar, year: number, month: number): number {
  return monthLength(cal, year, month);
}

/* ------------------------------------------------------------------ */
/* Back to text (the inverse of parseDate / parseRange)                */
/* ------------------------------------------------------------------ */

/** Write a span in the text format, so it can be edited and parsed again. */
export function spanToText(span: DateSpan, ctx: { defaultCalendarId: string }): string {
  const e = span.entered;
  let text = String(e.year);
  if (e.month !== undefined) text += `-${pad(e.month)}`;
  if (e.day !== undefined) text += `-${pad(e.day)}`;
  if (e.hour !== undefined) text += `T${pad(e.hour)}:${pad(e.minute ?? 0)}`;
  if (e.second !== undefined) text += `:${pad(e.second)}`;
  if (span.circa) text = `c.${text}`;
  if (span.calendarId !== ctx.defaultCalendarId) text = `${span.calendarId}:${text}`;
  return text;
}

/** Inverse of parseRange. A single date whose start and end are the same span is written once. */
export function rangeToText(
  start: DateSpan | null | undefined,
  end: DateSpan | null | undefined,
  ctx: { defaultCalendarId: string },
): string {
  if (!start && !end) return "";
  if (
    start &&
    end &&
    start.start === end.start &&
    start.end === end.end &&
    start.calendarId === end.calendarId
  ) {
    return spanToText(start, ctx);
  }
  return `${start ? spanToText(start, ctx) : ""}..${end ? spanToText(end, ctx) : ""}`;
}
