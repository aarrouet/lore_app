/**
 * Feature tests on Earth level 1: the whole world from 401 BC (-400) to 1900.
 * They exercise the calendar engine, dated names, the place tree, filters,
 * chronology scope and detail, and the relationship graph on real data.
 */
import { describe, expect, it } from "vitest";
import {
  type CompiledCalendar,
  type Filter,
  WorldIndex,
  formatSpan,
  fromCalendarDate,
  parseDate,
  toCalendarDate,
} from "@lore/core";
import { type LoadedWorld, checkConsistency, loadEarth } from "./index.js";

const earth: LoadedWorld = loadEarth({ upTo: "1-world" });
const world = new WorldIndex(earth.data);
const standard: CompiledCalendar = earth.calendars.get("standard")!;

/** Seconds at the start of a standard-calendar date. Negative years are astronomical. */
const at = (year: number, month = 1, day = 1) => fromCalendarDate({ year, month, day }, standard);
const ids = (entries: { id: string }[]) => entries.map((e) => e.id).sort();

describe("loading", () => {
  it("loads a sizeable world with every kind of entry", () => {
    const count = (type: string) => world.all().filter((e) => world.typeIsA(e.type, type)).length;
    expect(count("place")).toBeGreaterThanOrEqual(55);
    expect(count("polity")).toBeGreaterThanOrEqual(30);
    expect(earth.data.territory.coverages.length).toBeGreaterThanOrEqual(45);
    expect(count("character")).toBeGreaterThanOrEqual(30);
    expect(count("event")).toBeGreaterThanOrEqual(50);
    expect(count("era")).toBe(4);
    expect(count("group")).toBeGreaterThanOrEqual(10);
    expect(earth.data.relations.length).toBeGreaterThanOrEqual(100);
    expect(earth.data.polity.reigns.length).toBeGreaterThanOrEqual(25);
  });

  it("is consistent: participants alive, sub-events inside parents, relations inside lifespans", () => {
    expect(checkConsistency(world)).toEqual([]);
  });

  it("covers the whole test range, from -400 to 1900", () => {
    const starts = world.all().flatMap((e) => (e.time?.start != null ? [e.time.start] : []));
    expect(Math.min(...starts)).toBeLessThan(at(-400));
    expect(world.filter({ existsAt: at(1900) }, 0).length).toBeGreaterThan(30);
  });
});

describe("calendars on real dates", () => {
  it("stores Julian dates and shows them in either calendar", () => {
    const fall = world.require("fall-of-constantinople");
    expect(fall.timeEnd?.calendarId).toBe("julian");
    expect(formatSpan(fall.timeEnd!, earth)).toBe("29 May 1453");
    expect(formatSpan(fall.timeEnd!, earth, { calendarId: "standard" })).toBe("7 June 1453");
    const weekday = toCalendarDate(fall.timeEnd!.start, standard).weekday;
    expect(standard.def.weekdays[weekday]).toBe("Tuesday");
  });

  it("handles BC dates as astronomical years with BC labels for display", () => {
    const ides = world.require("assassination-of-caesar").timeStart!;
    expect(ides.entered).toEqual({ year: -43, month: 3, day: 15 });
    expect(formatSpan(ides, earth, { yearStyle: "bc-ad" })).toBe("15 March 44 BC");
    expect(world.existsAt("julius-caesar", ides.start)).toBe(true);
    expect(world.existsAt("julius-caesar", ides.end)).toBe(false);
  });

  it("keeps fuzzy dates fuzzy", () => {
    expect(world.require("printing-press").timeStart).toMatchObject({ circa: true, precision: "year" });
  });

  it("puts the Gregorian leap day 1600 but not 1700 or 1900", () => {
    expect(() => parseDate("1600-02-29", earth.dateContext)).not.toThrow();
    expect(() => parseDate("1700-02-29", earth.dateContext)).toThrow();
    expect(() => parseDate("julian:1700-02-29", earth.dateContext)).not.toThrow();
  });
});

describe("names that change over time", () => {
  it("calls Constantinople Byzantium before 11 May 330", () => {
    expect(world.nameAt("constantinople", at(300))).toBe("Byzantium");
    expect(world.nameAt("constantinople", at(330, 5, 1))).toBe("Byzantium");
    expect(world.nameAt("constantinople", at(330, 6, 1))).toBe("Constantinople");
    expect(world.nameAt("constantinople", at(1500))).toBe("Constantinople");
  });

  it("follows Gaul, Tenochtitlan, Great Britain and Octavian", () => {
    expect(world.nameAt("france", at(-50))).toBe("Gaul");
    expect(world.nameAt("france", at(1000))).toBe("France");
    expect(world.nameAt("mexico-city", at(1500))).toBe("Tenochtitlan");
    expect(world.nameAt("mexico-city", at(1600))).toBe("Mexico City");
    expect(world.nameAt("united-kingdom", at(1750))).toBe("Kingdom of Great Britain");
    expect(world.nameAt("united-kingdom", at(1850))).toBe("United Kingdom");
    expect(world.nameAt("augustus", at(-40))).toBe("Octavian");
    expect(world.nameAt("augustus", at(1))).toBe("Augustus");
  });
});

describe("place tree", () => {
  it("builds breadcrumbs from the world down", () => {
    expect(world.breadcrumbAt("paris", at(1574))).toEqual(["earth", "europe", "france", "paris"]);
    expect(world.depthAt("earth", 0)).toBe(0);
    expect(world.depthAt("france", 0)).toBe(2);
  });

  it("lists the children of a place", () => {
    const shrines = ["mount-longhu", "mount-tai", "qufu", "wudang-mountains"];
    expect(world.childrenAt("china", at(1500)).sort()).toEqual(["beijing", "lhasa", ...shrines]);
    expect(world.childrenAt("china", at(-210)).sort()).toEqual(["beijing", ...shrines, "xianyang"]);
  });

  it("knows who controls a region at a given year", () => {
    const control = (place: string, t: number) =>
      world.coveragesAt(place, t, "control").map((x) => x.coverage.holder);
    expect(control("italy", at(100))).toEqual(["roman-empire"]);
    expect(control("italy", at(-100))).toEqual(["roman-republic"]);
    expect(control("china", at(1650))).toEqual(["qing-dynasty"]);
    // Between the fall of Beijing and the Qing entry, nobody holds China in this data.
    expect(control("china", at(1644, 5, 1))).toEqual([]);
    expect(control("constantinople", at(1453, 5, 1))).toEqual(["byzantine-empire"]);
    expect(control("constantinople", at(1453, 7, 1))).toEqual(["ottoman-empire"]);
  });

  it("keeps countries out of the place tree", () => {
    expect(world.parentAt("kingdom-of-france", at(1500))).toBeUndefined();
    expect(world.typeIsA(world.require("kingdom-of-france").type, "place")).toBe(false);
    expect(world.typeIsA(world.require("kingdom-of-france").type, "polity")).toBe(true);
  });

  it("shows what covers a city through the places above it", () => {
    const paris = world.coveragesAt("paris", at(1600));
    expect(paris.map((x) => [x.coverage.layer, x.coverage.holder, x.inheritedFrom])).toEqual([
      ["control", "kingdom-of-france", "france"],
      ["culture", "french-culture", "france"],
    ]);
    // A layer that does not inherit (claims) shows nothing; the city has nothing of its own.
    expect(world.coveragesAt("paris", at(1600), "claims")).toEqual([]);
  });

  it("lists the territory of a polity at a date", () => {
    const held = (id: string, t: number) =>
      world
        .heldAt(id, t, "control")
        .map((c) => c.place)
        .sort();
    expect(held("roman-empire", at(100))).toEqual(["british-isles", "egypt", "france", "greece", "italy"]);
    expect(held("roman-empire", at(450))).toEqual(["france", "italy"]);
    expect(held("byzantine-empire", at(1400))).toEqual(["constantinople"]);
  });
});

describe("filters", () => {
  const run = (filter: Filter, t: number) => ids(world.filter(filter, t));

  it("finds the characters alive in 1500", () => {
    expect(run({ and: [{ type: ["character"] }, { existsAt: "$t" }] }, at(1500))).toEqual([
      "chaitanya",
      "christopher-columbus",
      "conrad-grebel",
      "guru-nanak",
      "hernan-cortes",
      "leonardo-da-vinci",
      "martin-luther",
      "moctezuma-ii",
      "suleiman",
      "ulrich-zwingli",
    ]);
  });

  it("includes sub-types when filtering on a parent type", () => {
    const places = world.filter({ type: ["place"] }, 0);
    expect(places.some((e) => e.type === "city")).toBe(true);
    expect(places.some((e) => e.type === "region")).toBe(true);
    expect(places.some((e) => e.type === "state")).toBe(false);
    expect(run({ type: ["polity"] }, 0)).toContain("kingdom-of-france");
    expect(run({ type: ["battle"] }, 0)).toContain("battle-of-waterloo");
    expect(run({ type: ["event"] }, 0)).toContain("battle-of-waterloo");
  });

  it("finds events inside France in the 15th century", () => {
    const filter: Filter = {
      and: [{ type: ["event"] }, { inside: "france" }, { existsBetween: [at(1400), at(1500)] }],
    };
    expect(run(filter, 0)).toEqual(["hundred-years-war", "siege-of-orleans"]);
  });

  it("finds members of a dynasty by relation, and rulers by reign", () => {
    // Membership is lasting: it only holds while the member is alive (both were in 1220).
    expect(run({ related: { kind: "member_of", to: "house-of-borjigin" } }, at(1220))).toEqual([
      "genghis-khan",
      "kublai-khan",
    ]);
    expect(run({ rules: { polity: "ottoman-empire" } }, at(1445))).toEqual(["mehmed-ii"]);
    expect(run({ rules: { polity: "ottoman-empire" } }, at(1448))).toEqual([]);
    expect(run({ rules: { polity: "ottoman-empire" } }, at(1460))).toEqual(["mehmed-ii"]);
  });

  it("combines tags, importance, text and negation", () => {
    const explorers = run({ and: [{ tags: { any: ["explorer"] } }, { not: { importance: { gte: 4 } } }] }, 0);
    expect(explorers).toEqual(["marco-polo"]);
    expect(run({ text: "sun king" }, 0)).toEqual(["louis-xiv"]);
    // A polity is inside the places it controls.
    expect(run({ and: [{ type: ["state"] }, { existsAt: "$t" }, { inside: "americas" }] }, at(1500))).toEqual(
      ["aztec-empire", "inca-empire"],
    );
  });

  it("finds places by what covers them, and holders by where they are", () => {
    expect(
      run(
        {
          and: [
            { type: ["city"] },
            { existsAt: "$t" },
            { coveredBy: { holder: "roman-empire", layer: "control" } },
          ],
        },
        at(100),
      ),
    ).toEqual(["alexandria", "athens", "canterbury", "london", "orleans", "paris", "rome", "thebes"]);
    expect(run({ covers: { place: "london", layer: "control" } }, at(1800))).toEqual(["united-kingdom"]);
  });
});

describe("chronology: scope and automatic detail", () => {
  const range = { from: at(-400), to: at(1901) };

  it("shows only key events (importance 4 and 5) for the whole world", () => {
    const r = world.eventsInScope(range);
    expect(r.threshold).toBe(4);
    expect(r.events.every((e) => e.importance >= 4)).toBe(true);
    const shown = ids(r.events);
    expect(shown).toContain("fall-of-constantinople");
    expect(shown).not.toContain("travels-of-marco-polo");
    expect(shown).not.toContain("revolutions-of-1848");
    // Minor events: Marco Polo, 1848, and the smaller councils and declarations of the faiths.
    expect(r.hiddenCount).toBe(10);
  });

  it("returns events in chronological order", () => {
    const starts = world.eventsInScope(range).events.map((e) => e.time!.start!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it("limits a continent to its own events and adds world-changing ones as context", () => {
    const r = world.eventsInScope({ ...range, scope: "europe" });
    const shown = ids(r.events);
    expect(shown).toContain("black-death");
    expect(shown).toContain("battle-of-waterloo");
    expect(shown).not.toContain("mongol-conquests");
    expect(ids(r.context)).toContain("mongol-conquests");
    expect(r.context.every((e) => e.importance === 5)).toBe(true);
  });

  it("shows more detail for a country and everything for a city", () => {
    const france = world.eventsInScope({ ...range, scope: "france" });
    expect(france.threshold).toBe(3);
    expect(ids(france.events)).toEqual([
      "battle-of-tours",
      "french-revolution",
      "hundred-years-war",
      "siege-of-orleans",
      "storming-of-the-bastille",
      "treaty-of-verdun",
    ]);
    const paris = world.eventsInScope({ ...range, scope: "paris" });
    expect(paris.threshold).toBe(1);
    expect(ids(paris.events)).toEqual(["storming-of-the-bastille"]);
  });

  it("only returns events overlapping the visible range", () => {
    const r = world.eventsInScope({ from: at(1500), to: at(1600) });
    expect(ids(r.events)).toContain("reformation");
    expect(ids(r.events)).not.toContain("fall-of-constantinople");
  });

  it("raises the threshold when too many events would be shown", () => {
    const r = world.eventsInScope({ ...range, maxEvents: 25 });
    expect(r.threshold).toBe(5);
    expect(r.events.length).toBeLessThanOrEqual(25);
    expect(r.events.every((e) => e.importance === 5)).toBe(true);
  });

  it("keeps sub-events under their parent", () => {
    expect(world.subEventsOf("punic-wars").sort()).toEqual(["destruction-of-carthage", "second-punic-war"]);
    expect(world.subEventsOf("second-punic-war")).toEqual(["battle-of-cannae"]);
  });
});

describe("relationship graph", () => {
  it("shows Cleopatra with Caesar in 45 BC and with Antony in 35 BC", () => {
    const g45 = world.graphNeighborhood("cleopatra", at(-44), { kinds: ["lover_of"] });
    expect(ids(g45.nodes.map((n) => n.entry))).toEqual(["cleopatra", "julius-caesar"]);
    const g35 = world.graphNeighborhood("cleopatra", at(-34), { kinds: ["lover_of"] });
    expect(ids(g35.nodes.map((n) => n.entry))).toEqual(["cleopatra", "mark-antony"]);
  });

  it("turns allies into enemies over time", () => {
    const kinds = (t: number) =>
      world
        .relationsAt("augustus", t)
        .filter((r) => r.to === "mark-antony")
        .map((r) => r.kind);
    expect(kinds(at(-40))).toEqual(["allied_with"]);
    expect(kinds(at(-31))).toEqual(["enemy_of"]);
  });

  it("fades people who are dead at the current year", () => {
    const g = world.graphNeighborhood("augustus", at(-20), { kinds: ["parent_of"] });
    const caesar = g.nodes.find((n) => n.entry.id === "julius-caesar");
    expect(caesar?.faded).toBe(true);
    expect(g.nodes.find((n) => n.entry.id === "augustus")?.faded).toBe(false);
  });

  it("expands two steps: Aristotle to Alexander to Philip", () => {
    const g = world.graphNeighborhood("aristotle", at(-341), { depth: 2, kinds: ["mentor_of", "parent_of"] });
    expect(ids(g.nodes.map((n) => n.entry))).toEqual([
      "alexander-the-great",
      "aristotle",
      "philip-ii-of-macedon",
    ]);
    expect(g.edges).toHaveLength(2);
  });
});

describe("transitions", () => {
  it("are all consistent with the dates of their entries", () => {
    expect(checkConsistency(world).filter((i) => i.code.startsWith("transition"))).toEqual([]);
    expect(earth.data.transitions.length).toBeGreaterThanOrEqual(9);
  });

  it("splits the Carolingian Empire in three at Verdun", () => {
    const fate = world.fateOf("carolingian-empire")!;
    expect(fate.kind).toBe("split");
    expect(fate.after.map((s) => s.entry)).toEqual(["west-francia", "middle-francia", "east-francia"]);
    expect(world.originOf("east-francia")?.id).toBe(fate.id);
    expect(world.existsAt("carolingian-empire", at(843, 9))).toBe(false);
    expect(world.existsAt("west-francia", at(843, 9))).toBe(true);
  });

  it("traces the lineage of the Byzantine Empire", () => {
    expect(world.lineage("byzantine-empire")).toEqual({
      predecessors: ["roman-empire", "roman-republic"],
      successors: ["ottoman-empire"],
    });
  });

  it("keeps Charlemagne as Pepin's son long after Pepin's death", () => {
    const parents = world
      .relationsAt("charlemagne", at(800))
      .filter((r) => r.kind === "parent_of")
      .map((r) => r.from);
    expect(parents).toContain("pepin-the-short");
  });
});
