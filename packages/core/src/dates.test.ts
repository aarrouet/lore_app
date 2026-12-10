import { describe, expect, it } from "vitest";
import {
  type CompiledCalendar,
  type DateTextContext,
  GREGORIAN_STANDARD,
  compileCalendar,
  formatInstant,
  formatSpan,
  fromCalendarDate,
  parseDate,
  parseRange,
  reencodeSpan,
  spanFromParts,
} from "./index.js";

const gregorian = compileCalendar(GREGORIAN_STANDARD);
const julian = compileCalendar({
  ...GREGORIAN_STANDARD,
  id: "julian",
  name: "Julian",
  isStandard: false,
  epochDay: -2,
  leap: { month: 1, days: 1, rules: [{ every: 4, isLeap: true }] },
});
const ctx: DateTextContext = {
  calendars: new Map<string, CompiledCalendar>([
    ["standard", gregorian],
    ["julian", julian],
  ]),
  defaultCalendarId: "standard",
};
const at = (year: number, month = 1, day = 1, hour = 0, minute = 0) =>
  fromCalendarDate({ year, month, day, hour, minute }, gregorian);

describe("spans", () => {
  it("covers a whole year for a year-precision date", () => {
    const s = spanFromParts({ year: 1574 }, gregorian);
    expect(s).toMatchObject({ precision: "year", start: at(1574), end: at(1575), calendarId: "standard" });
  });

  it("covers a whole month, rolling December into the next year", () => {
    expect(spanFromParts({ year: 1574, month: 2 }, gregorian)).toMatchObject({
      start: at(1574, 2),
      end: at(1574, 3),
    });
    expect(spanFromParts({ year: 1574, month: 12 }, gregorian)).toMatchObject({ end: at(1575) });
  });

  it("covers one day, one hour or one minute", () => {
    expect(spanFromParts({ year: 1574, month: 1, day: 1 }, gregorian).end).toBe(at(1574, 1, 2));
    expect(spanFromParts({ year: 1574, month: 1, day: 1, hour: 10 }, gregorian).end).toBe(at(1574, 1, 1, 11));
    const minute = spanFromParts({ year: 1574, month: 1, day: 1, hour: 10, minute: 30 }, gregorian);
    expect(minute).toMatchObject({
      precision: "minute",
      start: at(1574, 1, 1, 10, 30),
      end: at(1574, 1, 1, 10, 31),
    });
  });

  it("refuses a day without a month", () => {
    expect(() => spanFromParts({ year: 1574, day: 3 }, gregorian)).toThrow(RangeError);
  });
});

describe("parsing date text", () => {
  it("reads years, days and times", () => {
    expect(parseDate("1574", ctx)).toMatchObject({ precision: "year", start: at(1574) });
    expect(parseDate("1574-05-30", ctx)).toMatchObject({ precision: "day", start: at(1574, 5, 30) });
    expect(parseDate("1574-01-01T10:30", ctx)).toMatchObject({
      precision: "minute",
      start: at(1574, 1, 1, 10, 30),
    });
    expect(parseDate("1574-01-01 10:30:15", ctx)).toMatchObject({ precision: "second" });
  });

  it("reads negative astronomical years and BC years", () => {
    expect(parseDate("-400", ctx).entered).toEqual({ year: -400 });
    expect(parseDate("401 BC", ctx).entered).toEqual({ year: -400 });
    expect(parseDate("44-03-15 BC", ctx).entered).toEqual({ year: -43, month: 3, day: 15 });
    expect(() => parseDate("0 BC", ctx)).toThrow(RangeError);
  });

  it("reads circa and a calendar prefix", () => {
    expect(parseDate("c.1440", ctx)).toMatchObject({ circa: true, entered: { year: 1440 } });
    const fall = parseDate("julian:1453-05-29", ctx);
    expect(fall.calendarId).toBe("julian");
    expect(fall.start).toBe(at(1453, 6, 7));
  });

  it("rejects text it cannot read and unknown calendars", () => {
    expect(() => parseDate("May 1574", ctx)).toThrow(SyntaxError);
    expect(() => parseDate("1574-02-30", ctx)).toThrow(RangeError);
    expect(() => parseDate("shire:1400", ctx)).toThrow(/Unknown calendar/);
  });

  it("reads ranges, open on either side", () => {
    const war = parseRange("1618..1648", ctx);
    expect(war.range).toEqual({ start: at(1618), end: at(1649) });
    expect(parseRange("1707..", ctx).range).toEqual({ start: at(1707), end: null });
    expect(parseRange("..146 BC", ctx).range).toEqual({ start: null, end: at(-144) });
    expect(parseRange("1574-05-30", ctx).range).toEqual({ start: at(1574, 5, 30), end: at(1574, 5, 31) });
    expect(() => parseRange("1648..1618", ctx)).toThrow(RangeError);
  });
});

describe("display", () => {
  it("formats at the stored precision, in the calendar it was typed in", () => {
    expect(formatSpan(parseDate("1574", ctx), ctx)).toBe("1574");
    expect(formatSpan(parseDate("1574-05-30", ctx), ctx)).toBe("30 May 1574");
    expect(formatSpan(parseDate("c.1440", ctx), ctx)).toBe("c. 1440");
    expect(formatSpan(parseDate("1574-01-01T09:05", ctx), ctx)).toBe("1 January 1574, 09:05");
    expect(formatSpan(parseDate("julian:1453-05-29", ctx), ctx)).toBe("29 May 1453");
  });

  it("can show the same moment in another calendar or with BC labels", () => {
    expect(formatSpan(parseDate("julian:1453-05-29", ctx), ctx, { calendarId: "standard" })).toBe(
      "7 June 1453",
    );
    expect(formatSpan(parseDate("44-03-15 BC", ctx), ctx, { yearStyle: "bc-ad" })).toBe("15 March 44 BC");
    expect(formatInstant(at(-400), gregorian, "year")).toBe("-400");
  });
});

describe("editing a calendar after dates exist", () => {
  it("keeps the labels when spans are re-encoded from their typed parts", () => {
    const span = parseDate("1574-03-03", ctx);
    // The user adds 10 days to January in the standard calendar.
    const months = GREGORIAN_STANDARD.months.map((m, i) => (i === 0 ? { ...m, days: 41 } : m));
    const edited = compileCalendar({ ...GREGORIAN_STANDARD, months });

    // Keep the moments: the instant does not move, so the label changes.
    expect(formatInstant(span.start, edited, "day")).not.toBe("3 March 1574");
    // Keep the labels: recompute from what was typed.
    const kept = reencodeSpan(span, edited);
    expect(formatInstant(kept.start, edited, "day")).toBe("3 March 1574");
    expect(kept.entered).toEqual(span.entered);
  });
});

describe("writing dates back as text", () => {
  it("round-trips every supported form", async () => {
    const { rangeToText } = await import("./index.js");
    for (const text of [
      "1574",
      "1574-05-30",
      "1574-01-01T10:30",
      "1574-01-01T10:30:15",
      "-400",
      "c.1440",
      "julian:1453-05-29",
      "julian:c.1453",
      "1618..1648",
      "1707..",
      "..-145",
    ]) {
      const parsed = parseRange(text, ctx);
      expect(rangeToText(parsed.start, parsed.end, ctx)).toBe(text);
    }
  });

  it("writes BC input in astronomical years", async () => {
    const { rangeToText } = await import("./index.js");
    const parsed = parseRange("44-03-15 BC", ctx);
    expect(rangeToText(parsed.start, parsed.end, ctx)).toBe("-43-03-15");
  });
});
