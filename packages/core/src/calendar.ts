/**
 * Calendar engine.
 *
 * Every moment in a world is stored as one integer: seconds since the start of
 * year 0 of the world's standard calendar ("standard day 0, 00:00:00").
 * A day is always 86,400 seconds. Calendars only differ from the week upward:
 * their own weekdays, months, year 0 (epoch) and leap-year rules.
 *
 * Converting between two calendars always goes through seconds:
 *   calendar A -> seconds -> calendar B
 */
import { z } from "zod";
import { floorDiv, gcd, mod } from "./math.js";

export const SECONDS_PER_DAY = 86_400;
export const SECONDS_PER_HOUR = 3_600;
export const SECONDS_PER_MINUTE = 60;

/** Largest leap cycle we precompute (lcm of all `every` values). */
const MAX_CYCLE_YEARS = 1_000_000;

export const LeapRuleSchema = z.object({
  /** The rule matches years where (year - offset) is a multiple of `every`. */
  every: z.number().int().min(1),
  offset: z.number().int().default(0),
  /** What a matching year is. The LAST matching rule in the list wins. */
  isLeap: z.boolean(),
});
export type LeapRule = z.infer<typeof LeapRuleSchema>;

export const MonthSchema = z
  .object({
    name: z.string().min(1),
    /** Length in days. Give either `days` or `weeks`. */
    days: z.number().int().min(1).optional(),
    /** Length in weeks of this calendar; converted to days. */
    weeks: z.number().int().min(1).optional(),
  })
  .refine((m) => (m.days === undefined) !== (m.weeks === undefined), {
    message: "A month needs exactly one of `days` or `weeks`",
  });
export type Month = z.infer<typeof MonthSchema>;

export const CalendarSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    isStandard: z.boolean().default(false),
    /** Standard day number on which this calendar's year 0, month 1, day 1 begins. */
    epochDay: z.number().int(),
    weekdays: z.array(z.string().min(1)).min(1),
    /** Standard day `day` is weekday index `weekday` (0-based) of this calendar. */
    weekAnchor: z.object({ day: z.number().int(), weekday: z.number().int().min(0) }),
    months: z.array(MonthSchema).min(1),
    leap: z
      .object({
        /** 0-based index of the month that gets the extra days. */
        month: z.number().int().min(0),
        days: z.number().int().min(1),
        rules: z.array(LeapRuleSchema).min(1),
      })
      .optional(),
  })
  .superRefine((c, ctx) => {
    if (c.weekAnchor.weekday >= c.weekdays.length) {
      ctx.addIssue({ code: "custom", message: "weekAnchor.weekday is out of range", path: ["weekAnchor"] });
    }
    if (c.leap && c.leap.month >= c.months.length) {
      ctx.addIssue({ code: "custom", message: "leap.month is out of range", path: ["leap", "month"] });
    }
  });
export type Calendar = z.infer<typeof CalendarSchema>;
export type CalendarInput = z.input<typeof CalendarSchema>;

export interface CompiledCalendar {
  readonly def: Calendar;
  /** Month lengths in a common (non-leap) year. */
  readonly monthDays: readonly number[];
  /** Days in a common year. */
  readonly commonYearDays: number;
  readonly cycleYears: number;
  readonly leapsPerCycle: number;
  /** leapPrefix[k] = number of leap years among cycle years 0..k-1. */
  readonly leapPrefix: Int32Array;
}

/** A date written in a given calendar. Month and day are 1-based, weekday 0-based. */
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export type DateParts = Partial<Omit<CalendarDate, "weekday">> & { year: number };

function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}

function ruleMatches(rule: LeapRule, year: number): boolean {
  return mod(year - rule.offset, rule.every) === 0;
}

function leapByRules(rules: readonly LeapRule[], year: number): boolean {
  let leap = false;
  for (const rule of rules) if (ruleMatches(rule, year)) leap = rule.isLeap;
  return leap;
}

/** Validate a calendar definition and precompute what conversions need. */
export function compileCalendar(input: CalendarInput | Calendar): CompiledCalendar {
  const def = CalendarSchema.parse(input);
  const weekLength = def.weekdays.length;
  const monthDays = def.months.map((m) => m.days ?? (m.weeks as number) * weekLength);
  const commonYearDays = monthDays.reduce((a, b) => a + b, 0);

  let cycleYears = 1;
  if (def.leap) {
    for (const r of def.leap.rules) {
      cycleYears = lcm(cycleYears, r.every);
      if (cycleYears > MAX_CYCLE_YEARS) {
        throw new RangeError(`Leap rules repeat every ${cycleYears} years, more than ${MAX_CYCLE_YEARS}`);
      }
    }
  }
  const leapPrefix = new Int32Array(cycleYears + 1);
  for (let y = 0; y < cycleYears; y++) {
    const leap = def.leap ? leapByRules(def.leap.rules, y) : false;
    leapPrefix[y + 1] = (leapPrefix[y] as number) + (leap ? 1 : 0);
  }
  return {
    def,
    monthDays,
    commonYearDays,
    cycleYears,
    leapsPerCycle: leapPrefix[cycleYears] as number,
    leapPrefix,
  };
}

export function isLeapYear(cal: CompiledCalendar, year: number): boolean {
  return cal.def.leap ? leapByRules(cal.def.leap.rules, year) : false;
}

export function yearLength(cal: CompiledCalendar, year: number): number {
  return cal.commonYearDays + (isLeapYear(cal, year) ? (cal.def.leap?.days ?? 0) : 0);
}

/** Length in days of a 1-based month in a given year. */
export function monthLength(cal: CompiledCalendar, year: number, month: number): number {
  const base = cal.monthDays[month - 1];
  if (base === undefined) throw new RangeError(`Month ${month} does not exist in ${cal.def.name}`);
  const leap = cal.def.leap;
  return leap && leap.month === month - 1 && isLeapYear(cal, year) ? base + leap.days : base;
}

/** Number of leap years in [0, year) (negative when year < 0). */
function leapsBefore(cal: CompiledCalendar, year: number): number {
  const cycles = floorDiv(year, cal.cycleYears);
  const rest = year - cycles * cal.cycleYears;
  return cycles * cal.leapsPerCycle + (cal.leapPrefix[rest] as number);
}

/** Days from this calendar's epoch to the first day of `year`. */
export function daysBeforeYear(cal: CompiledCalendar, year: number): number {
  return year * cal.commonYearDays + leapsBefore(cal, year) * (cal.def.leap?.days ?? 0);
}

function yearOfDay(cal: CompiledCalendar, dayFromEpoch: number): number {
  const avg = cal.commonYearDays + ((cal.def.leap?.days ?? 0) * cal.leapsPerCycle) / cal.cycleYears;
  let year = Math.floor(dayFromEpoch / avg);
  while (daysBeforeYear(cal, year) > dayFromEpoch) year--;
  while (daysBeforeYear(cal, year + 1) <= dayFromEpoch) year++;
  return year;
}

export function weekdayOfDay(cal: CompiledCalendar, standardDay: number): number {
  const { weekAnchor, weekdays } = cal.def;
  return mod(standardDay - weekAnchor.day + weekAnchor.weekday, weekdays.length);
}

/** Seconds since the standard epoch -> date in `cal`. */
export function toCalendarDate(seconds: number, cal: CompiledCalendar): CalendarDate {
  if (!Number.isSafeInteger(seconds)) throw new RangeError(`Not a whole number of seconds: ${seconds}`);
  const standardDay = floorDiv(seconds, SECONDS_PER_DAY);
  const secondOfDay = seconds - standardDay * SECONDS_PER_DAY;
  const d = standardDay - cal.def.epochDay;
  const year = yearOfDay(cal, d);
  let dayOfYear = d - daysBeforeYear(cal, year);
  let month = 1;
  for (;;) {
    const len = monthLength(cal, year, month);
    if (dayOfYear < len) break;
    dayOfYear -= len;
    month++;
  }
  return {
    year,
    month,
    day: dayOfYear + 1,
    hour: Math.floor(secondOfDay / SECONDS_PER_HOUR),
    minute: Math.floor((secondOfDay % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE),
    second: secondOfDay % SECONDS_PER_MINUTE,
    weekday: weekdayOfDay(cal, standardDay),
  };
}

function checkRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} ${value} is outside ${min}..${max}`);
  }
}

/** Date in `cal` -> seconds since the standard epoch. Missing parts default to the start. */
export function fromCalendarDate(parts: DateParts, cal: CompiledCalendar): number {
  const { year, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts;
  if (!Number.isInteger(year)) throw new RangeError(`Year ${year} is not a whole number`);
  checkRange("Month", month, 1, cal.monthDays.length);
  checkRange("Day", day, 1, monthLength(cal, year, month));
  checkRange("Hour", hour, 0, 23);
  checkRange("Minute", minute, 0, 59);
  checkRange("Second", second, 0, 59);
  let dayOfYear = day - 1;
  for (let m = 1; m < month; m++) dayOfYear += monthLength(cal, year, m);
  const standardDay = cal.def.epochDay + daysBeforeYear(cal, year) + dayOfYear;
  return standardDay * SECONDS_PER_DAY + hour * SECONDS_PER_HOUR + minute * SECONDS_PER_MINUTE + second;
}

/** Convert a date written in one calendar into another. */
export function convertDate(parts: DateParts, from: CompiledCalendar, to: CompiledCalendar): CalendarDate {
  return toCalendarDate(fromCalendarDate(parts, from), to);
}

export type YearStyle = "astronomical" | "bc-ad";

/** Astronomical numbering has a year 0: year 0 = 1 BC, year -400 = 401 BC. */
export function formatYear(year: number, style: YearStyle = "astronomical"): string {
  if (style === "bc-ad" && year <= 0) return `${1 - year} BC`;
  return String(year);
}

/** 1 BC -> 0, 401 BC -> -400. */
export function yearFromBC(bcYear: number): number {
  if (!Number.isInteger(bcYear) || bcYear < 1) throw new RangeError(`There is no year ${bcYear} BC`);
  return 1 - bcYear;
}

/**
 * The template every new world starts with: our real (proleptic Gregorian)
 * calendar with astronomical year numbering, so 0000-01-01 is standard day 0.
 * Weekdays match history: 1 January of year 0 was a Saturday.
 */
export const GREGORIAN_STANDARD: Calendar = CalendarSchema.parse({
  id: "standard",
  name: "Standard (Gregorian)",
  isStandard: true,
  epochDay: 0,
  weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  weekAnchor: { day: 0, weekday: 5 },
  months: [
    { name: "January", days: 31 },
    { name: "February", days: 28 },
    { name: "March", days: 31 },
    { name: "April", days: 30 },
    { name: "May", days: 31 },
    { name: "June", days: 30 },
    { name: "July", days: 31 },
    { name: "August", days: 31 },
    { name: "September", days: 30 },
    { name: "October", days: 31 },
    { name: "November", days: 30 },
    { name: "December", days: 31 },
  ],
  leap: {
    month: 1,
    days: 1,
    rules: [
      { every: 4, isLeap: true },
      { every: 100, isLeap: false },
      { every: 400, isLeap: true },
    ],
  },
});
