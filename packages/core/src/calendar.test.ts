import { describe, expect, it } from "vitest";
import {
  type CalendarInput,
  GREGORIAN_STANDARD,
  SECONDS_PER_DAY,
  compileCalendar,
  convertDate,
  daysBeforeYear,
  formatYear,
  fromCalendarDate,
  isLeapYear,
  monthLength,
  toCalendarDate,
  yearFromBC,
  yearLength,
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

/** Days since 0000-01-01 according to JavaScript's own proleptic Gregorian calendar. */
function jsDay(year: number, month: number, day: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  const origin = new Date(0);
  origin.setUTCFullYear(0, 0, 1);
  return Math.round((d.getTime() - origin.getTime()) / 86_400_000);
}

/** Small deterministic random generator so failures are reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("standard (Gregorian) calendar", () => {
  it("starts year 0 on standard day 0, a Saturday", () => {
    expect(fromCalendarDate({ year: 0 }, gregorian)).toBe(0);
    const d = toCalendarDate(0, gregorian);
    expect(d).toMatchObject({ year: 0, month: 1, day: 1, hour: 0 });
    expect(GREGORIAN_STANDARD.weekdays[d.weekday]).toBe("Saturday");
  });

  it("applies the 4 / 100 / 400 leap rules", () => {
    expect(isLeapYear(gregorian, 2000)).toBe(true);
    expect(isLeapYear(gregorian, 1900)).toBe(false);
    expect(isLeapYear(gregorian, 1600)).toBe(true);
    expect(isLeapYear(gregorian, 1574)).toBe(false);
    expect(isLeapYear(gregorian, 1576)).toBe(true);
    expect(isLeapYear(gregorian, 0)).toBe(true);
    expect(isLeapYear(gregorian, -4)).toBe(true);
    expect(isLeapYear(gregorian, -100)).toBe(false);
    expect(isLeapYear(gregorian, -400)).toBe(true);
    expect(yearLength(gregorian, 1900)).toBe(365);
    expect(yearLength(gregorian, 2000)).toBe(366);
    expect(monthLength(gregorian, 2000, 2)).toBe(29);
    expect(monthLength(gregorian, 1900, 2)).toBe(28);
  });

  it("agrees with JavaScript dates for 5,000 random days between -3000 and 3000", () => {
    const rand = rng(42);
    for (let i = 0; i < 5000; i++) {
      const year = Math.floor(rand() * 6000) - 3000;
      const month = 1 + Math.floor(rand() * 12);
      const day = 1 + Math.floor(rand() * monthLength(gregorian, year, month));
      const seconds = fromCalendarDate({ year, month, day }, gregorian);
      expect(seconds / SECONDS_PER_DAY).toBe(jsDay(year, month, day));
      const back = toCalendarDate(seconds, gregorian);
      expect(back).toMatchObject({ year, month, day });
      const js = new Date(0);
      js.setUTCFullYear(year, month - 1, day);
      // JS: 0 = Sunday. Ours: 0 = Monday.
      expect(back.weekday).toBe((js.getUTCDay() + 6) % 7);
    }
  });

  it("round-trips seconds, including times of day and negative years", () => {
    const rand = rng(7);
    for (let i = 0; i < 2000; i++) {
      const seconds = Math.floor((rand() - 0.5) * 2 * 200_000_000_000);
      const d = toCalendarDate(seconds, gregorian);
      expect(fromCalendarDate(d, gregorian)).toBe(seconds);
    }
  });

  it("knows real weekdays: 14 July 1789 was a Tuesday, 1 January 1900 a Monday", () => {
    const wd = (y: number, m: number, d: number) =>
      GREGORIAN_STANDARD.weekdays[
        toCalendarDate(fromCalendarDate({ year: y, month: m, day: d }, gregorian), gregorian).weekday
      ];
    expect(wd(1789, 7, 14)).toBe("Tuesday");
    expect(wd(1900, 1, 1)).toBe("Monday");
  });

  it("rejects dates that do not exist", () => {
    expect(() => fromCalendarDate({ year: 1900, month: 2, day: 29 }, gregorian)).toThrow(RangeError);
    expect(() => fromCalendarDate({ year: 1574, month: 13 }, gregorian)).toThrow(RangeError);
    expect(() => fromCalendarDate({ year: 1574, month: 1, day: 1, hour: 24 }, gregorian)).toThrow(RangeError);
    expect(() => fromCalendarDate({ year: 1.5 }, gregorian)).toThrow(RangeError);
  });
});

describe("Julian calendar (leap every 4 years)", () => {
  it("matches the Gregorian switch: Julian 5 October 1582 = Gregorian 15 October 1582", () => {
    expect(convertDate({ year: 1582, month: 10, day: 5 }, julian, gregorian)).toMatchObject({
      year: 1582,
      month: 10,
      day: 15,
    });
  });

  it("matches the Russian switch: Julian 1 February 1918 = Gregorian 14 February 1918", () => {
    expect(convertDate({ year: 1918, month: 2, day: 1 }, julian, gregorian)).toMatchObject({
      year: 1918,
      month: 2,
      day: 14,
    });
  });

  it("has 29 February in 1900, unlike the Gregorian calendar", () => {
    expect(monthLength(julian, 1900, 2)).toBe(29);
    expect(convertDate({ year: 1900, month: 2, day: 29 }, julian, gregorian)).toMatchObject({
      year: 1900,
      month: 3,
      day: 13,
    });
  });

  it("shares weekdays with the Gregorian calendar on the same day", () => {
    const s = fromCalendarDate({ year: 1453, month: 5, day: 29 }, julian);
    expect(toCalendarDate(s, julian).weekday).toBe(toCalendarDate(s, gregorian).weekday);
    // The fall of Constantinople, 29 May 1453 (Julian), was a Tuesday.
    expect(GREGORIAN_STANDARD.weekdays[toCalendarDate(s, julian).weekday]).toBe("Tuesday");
  });
});

describe("custom calendars", () => {
  const tabularIslamicLeapYears = [2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29];
  const islamicDef: CalendarInput = {
    id: "islamic",
    name: "Tabular Islamic",
    epochDay: 0,
    weekdays: ["al-Ahad", "al-Ithnayn", "ath-Thulatha", "al-Arbi'a", "al-Khamis", "al-Jumu'a", "as-Sabt"],
    weekAnchor: { day: 0, weekday: 6 },
    months: [
      "Muharram",
      "Safar",
      "Rabi al-Awwal",
      "Rabi al-Thani",
      "Jumada al-Ula",
      "Jumada al-Thani",
      "Rajab",
      "Shaban",
      "Ramadan",
      "Shawwal",
      "Dhu al-Qadah",
      "Dhu al-Hijjah",
    ].map((name, i) => ({ name, days: i % 2 === 0 ? 30 : 29 })),
    leap: {
      month: 11,
      days: 1,
      rules: tabularIslamicLeapYears.map((offset) => ({ every: 30, offset, isLeap: true })),
    },
  };

  it("supports cycles of several rules: 11 leap years and 10,631 days every 30 years", () => {
    const islamic = compileCalendar(islamicDef);
    expect(islamic.cycleYears).toBe(30);
    expect(islamic.leapsPerCycle).toBe(11);
    expect(daysBeforeYear(islamic, 30) - daysBeforeYear(islamic, 0)).toBe(10_631);
    expect(daysBeforeYear(islamic, -30)).toBe(-10_631);
    expect(isLeapYear(islamic, 2)).toBe(true);
    expect(isLeapYear(islamic, 3)).toBe(false);
  });

  it("can be anchored to a real date: 1 Muharram 1 AH = 16 July 622 (Julian), a Friday", () => {
    const draft = compileCalendar(islamicDef);
    const target = fromCalendarDate({ year: 622, month: 7, day: 16 }, julian) / SECONDS_PER_DAY;
    const islamic = compileCalendar({ ...islamicDef, epochDay: target - daysBeforeYear(draft, 1) });
    const s = fromCalendarDate({ year: 1, month: 1, day: 1 }, islamic);
    expect(toCalendarDate(s, julian)).toMatchObject({ year: 622, month: 7, day: 16 });
    expect(GREGORIAN_STANDARD.weekdays[toCalendarDate(s, gregorian).weekday]).toBe("Friday");
  });

  const fantasyDef: CalendarInput = {
    id: "imperial",
    name: "Imperial reckoning",
    epochDay: 100_000,
    weekdays: ["Firstday", "Seconday", "Thirday", "Fourday", "Fifday"],
    weekAnchor: { day: 100_000, weekday: 0 },
    months: [
      { name: "Frostmoon", weeks: 8 },
      { name: "Thawmoon", weeks: 6 },
      { name: "Sunmoon", days: 77 },
      { name: "Harvestmoon", weeks: 7 },
      { name: "Long Night", days: 3 },
    ],
  };

  it("converts months given in weeks into days and has no leap years when none are defined", () => {
    const imperial = compileCalendar(fantasyDef);
    expect(imperial.monthDays).toEqual([40, 30, 77, 35, 3]);
    expect(yearLength(imperial, 5)).toBe(185);
    expect(isLeapYear(imperial, 4)).toBe(false);
  });

  it("starts its year 0 and its week on the anchored standard day", () => {
    const imperial = compileCalendar(fantasyDef);
    const d = toCalendarDate(100_000 * SECONDS_PER_DAY, imperial);
    expect(d).toMatchObject({ year: 0, month: 1, day: 1, weekday: 0 });
    expect(toCalendarDate(99_999 * SECONDS_PER_DAY, imperial)).toMatchObject({
      year: -1,
      month: 5,
      day: 3,
      weekday: 4,
    });
  });

  it("converts any calendar to any other and back without loss", () => {
    const calendars = [gregorian, julian, compileCalendar(islamicDef), compileCalendar(fantasyDef)];
    const rand = rng(99);
    for (let i = 0; i < 3000; i++) {
      const seconds = Math.floor((rand() - 0.5) * 2 * 100_000_000_000);
      const a = calendars[i % calendars.length]!;
      const b = calendars[(i + 1 + Math.floor(rand() * 3)) % calendars.length]!;
      const inA = toCalendarDate(seconds, a);
      const inB = convertDate(inA, a, b);
      expect(fromCalendarDate(inB, b)).toBe(seconds);
      expect(convertDate(inB, b, a)).toEqual(inA);
    }
  });

  it("keeps hours, minutes and seconds identical across calendars", () => {
    const imperial = compileCalendar(fantasyDef);
    const s = fromCalendarDate({ year: 1574, month: 1, day: 1, hour: 10, minute: 30, second: 15 }, gregorian);
    expect(toCalendarDate(s, imperial)).toMatchObject({ hour: 10, minute: 30, second: 15 });
  });
});

describe("calendar validation", () => {
  it("rejects a week anchor outside the week", () => {
    expect(() => compileCalendar({ ...GREGORIAN_STANDARD, weekAnchor: { day: 0, weekday: 7 } })).toThrow();
  });
  it("rejects a month with both days and weeks", () => {
    expect(() =>
      compileCalendar({
        ...GREGORIAN_STANDARD,
        months: [{ name: "Odd", days: 3, weeks: 1 }],
        leap: undefined,
      }),
    ).toThrow();
  });
  it("rejects a leap month that does not exist", () => {
    expect(() =>
      compileCalendar({
        ...GREGORIAN_STANDARD,
        leap: { month: 12, days: 1, rules: [{ every: 4, isLeap: true }] },
      }),
    ).toThrow();
  });
  it("rejects leap rules whose cycle is absurdly long", () => {
    const rules = [999_983, 999_979].map((every) => ({ every, isLeap: true }));
    expect(() => compileCalendar({ ...GREGORIAN_STANDARD, leap: { month: 1, days: 1, rules } })).toThrow(
      RangeError,
    );
  });
});

describe("year numbering", () => {
  it("uses astronomical years and can show BC labels", () => {
    expect(yearFromBC(1)).toBe(0);
    expect(yearFromBC(401)).toBe(-400);
    expect(formatYear(-400)).toBe("-400");
    expect(formatYear(-400, "bc-ad")).toBe("401 BC");
    expect(formatYear(0, "bc-ad")).toBe("1 BC");
    expect(formatYear(1574, "bc-ad")).toBe("1574");
    expect(() => yearFromBC(0)).toThrow(RangeError);
  });
});
