/**
 * Feature tests on Earth level 2: Europe from 1500 to 1700, loaded on top of level 1.
 * They check dated capitals, rulers with gaps, religion changes, Julian versus
 * Gregorian dates, and how much of the chronology each zoom level shows.
 */
import { describe, expect, it } from "vitest";
import { WorldIndex, formatSpan, fromCalendarDate, isValidAt } from "@lore/core";
import { checkConsistency, loadEarth } from "./index.js";

const earth = loadEarth({ upTo: "2-europe" });
const world = new WorldIndex(earth.data);
const standard = earth.calendars.get("standard")!;
const at = (year: number, month = 1, day = 1) => fromCalendarDate({ year, month, day }, standard);
const ids = (entries: { id: string }[]) => entries.map((e) => e.id).sort();

/** The value of a field on an entry at time t, as the stored record. */
const fieldAt = (entry: string, field: string, t: number) =>
  earth.data.fieldValues
    .filter((v) => v.entry === entry && v.field === field && isValidAt(v.valid, t))
    .map((v) => v.value);

describe("loading level 2", () => {
  it("adds Europe 1500 to 1700 on top of the world level", () => {
    const level1 = new WorldIndex(loadEarth({ upTo: "1-world" }).data);
    expect(world.all().length - level1.all().length).toBeGreaterThanOrEqual(120);
    expect(level1.get("charles-v")).toBeUndefined();
    expect(world.get("charles-v")).toBeDefined();
  });

  it("is consistent", () => {
    expect(checkConsistency(world)).toEqual([]);
  });
});

describe("capitals that move", () => {
  it("moves the Habsburg capital to Prague under Rudolf II", () => {
    expect(fieldAt("habsburg-monarchy", "capital", at(1570))).toEqual([{ entry: "vienna" }]);
    expect(fieldAt("habsburg-monarchy", "capital", at(1600))).toEqual([{ entry: "prague" }]);
    expect(fieldAt("habsburg-monarchy", "capital", at(1650))).toEqual([{ entry: "vienna" }]);
  });

  it("moves the Polish-Lithuanian capital from Krakow to Warsaw", () => {
    expect(fieldAt("polish-lithuanian-commonwealth", "capital", at(1580))).toEqual([{ entry: "krakow" }]);
    expect(fieldAt("polish-lithuanian-commonwealth", "capital", at(1650))).toEqual([{ entry: "warsaw" }]);
  });

  it("turns Brandenburg-Prussia into the Kingdom of Prussia in 1701", () => {
    expect(world.existsAt("brandenburg-prussia", at(1650))).toBe(true);
    expect(world.existsAt("kingdom-of-prussia", at(1650))).toBe(false);
    expect(world.existsAt("kingdom-of-prussia", at(1701, 2, 1))).toBe(true);
  });
});

describe("rulers and allegiances over time", () => {
  it("leaves a gap in Ferdinand II's rule over Bohemia during the revolt", () => {
    const rules = (y: number, m = 1) => world.ruledAt("ferdinand-ii", at(y, m));
    expect(rules(1618)).toEqual(["kingdom-of-bohemia"]);
    expect(rules(1620, 1)).toEqual(["holy-roman-empire"]);
    expect(rules(1625).sort()).toEqual(["holy-roman-empire", "kingdom-of-bohemia"]);
  });

  it("follows the English crown from Henry VIII to Charles II, with a gap", () => {
    const king = (y: number) => world.reignAt("kingdom-of-england", at(y))?.rulers ?? [];
    expect(king(1540)).toEqual(["henry-viii"]);
    expect(king(1555)).toEqual(["mary-i-of-england"]);
    expect(king(1610)).toEqual(["james-i"]);
    expect(king(1655)).toEqual([]);
    expect(world.reignAt("commonwealth-of-england", at(1655))).toMatchObject({
      rulers: ["oliver-cromwell"],
      title: "Lord Protector",
      how: "appointment",
    });
    expect(world.reignAt("kingdom-of-england", at(1555))?.title).toBe("Queen");
    expect(king(1670)).toEqual(["charles-ii-of-england"]);
  });

  it("changes Queen Christina's church after her abdication", () => {
    const church = (y: number) =>
      world.outgoingAt("christina-of-sweden", "member_of", at(y)).filter((g) => g !== "house-of-vasa");
    expect(church(1640)).toEqual(["protestantism"]);
    expect(church(1660)).toEqual(["catholicism"]);
  });

  it("puts kingdoms under the Habsburgs and Spain through personal unions", () => {
    const over = (id: string, y: number) =>
      world
        .overlordsAt(id, at(y))
        .map((s) => `${s.overlord}:${s.kind}`)
        .sort();
    expect(over("kingdom-of-hungary", 1500)).toEqual([]);
    expect(over("kingdom-of-hungary", 1600)).toEqual(["habsburg-monarchy:personal union"]);
    expect(over("kingdom-of-portugal", 1600)).toEqual(["spain:personal union"]);
    expect(over("kingdom-of-portugal", 1650)).toEqual([]);
    expect(over("kingdom-of-bohemia", 1600)).toEqual([
      "habsburg-monarchy:personal union",
      "holy-roman-empire:member of an empire",
    ]);
    // Spain holds Naples and Milan through them: their direct control counts as Spain's.
    const through = world
      .heldThroughSubjectsAt("spain", at(1600))
      .map((c) => c.place)
      .sort();
    expect(through).toEqual(expect.arrayContaining(["milan", "naples", "portugal"]));
    // Subjects at any depth: Bohemia is under the Empire directly and through the Habsburgs.
    const underEmpire = world
      .all()
      .filter((e) => world.matches(e, { subjectOf: { overlord: "holy-roman-empire" } }, at(1600)))
      .map((e) => e.id)
      .sort();
    expect(underEmpire).toEqual(
      expect.arrayContaining([
        "duchy-of-milan",
        "habsburg-monarchy",
        "kingdom-of-bohemia",
        "kingdom-of-hungary",
      ]),
    );
  });

  it("gives faiths a standing in France that changes with the edicts", () => {
    const standing = (y: number) =>
      world
        .membersAt("kingdom-of-france", at(y))
        .filter((m) => m.member === "calvinism")
        .map((m) => m.standing);
    expect(standing(1570)).toEqual(["restricted"]);
    expect(standing(1600)).toEqual(["tolerated"]);
    expect(standing(1690)).toEqual(["banned"]);
    expect(
      world
        .all()
        .filter((e) =>
          world.matches(e, { memberOf: { polity: "kingdom-of-france", standing: ["privileged"] } }, at(1600)),
        )
        .map((e) => e.id)
        .sort(),
    ).toEqual(["first-estate", "second-estate"]);
    expect(world.officesAt("kingdom-of-france", at(1630)).map((o) => [o.office, o.holder])).toEqual([
      ["Chief minister", "richelieu"],
    ]);
  });

  it("splits Hungary into parts between 1541 and 1699", () => {
    const control = (t: number) =>
      world
        .coveragesAt("hungary", t, "control")
        .map((x) => `${x.coverage.holder}:${x.coverage.strength}:${x.coverage.zone ?? "whole"}`);
    expect(control(at(1500))).toEqual(["kingdom-of-hungary:direct:whole"]);
    expect(control(at(1600))).toEqual([
      "kingdom-of-hungary:direct:hungary#royal-hungary",
      "ottoman-empire:direct:hungary#central-hungary",
      "habsburg-monarchy:through a subject:hungary#royal-hungary",
    ]);
    expect(control(at(1700))).toEqual([
      "kingdom-of-hungary:direct:whole",
      "habsburg-monarchy:through a subject:whole",
    ]);
  });

  it("gives France a Huguenot (Calvinist) minority until 1685", () => {
    const religion = (t: number) =>
      world.coveragesAt("paris", t, "religion").map((x) => [x.coverage.holder, x.coverage.share ?? null]);
    expect(religion(at(1600))).toEqual([
      ["catholicism", null],
      ["calvinism", 10],
    ]);
    expect(religion(at(1700))).toEqual([["catholicism", null]]);
  });

  it("shows the Habsburg family in the graph", () => {
    const g = world.graphNeighborhood("charles-v", at(1550), { kinds: ["parent_of", "member_of"] });
    const nodes = g.nodes.map((n) => n.entry.id);
    expect(nodes).toEqual(
      expect.arrayContaining(["philip-ii-of-spain", "don-john-of-austria", "house-of-habsburg"]),
    );
  });
});

describe("blocks: traditions, doctrines, laws and traits", () => {
  it("changes French authority and religion law with the date", () => {
    expect(world.blocksAt("kingdom-of-france", at(1650), "authority")).toEqual(["auth-limited"]);
    expect(world.blocksAt("kingdom-of-france", at(1700), "authority")).toEqual(["auth-absolute"]);
    expect(world.blocksAt("kingdom-of-france", at(1600), "religion-law")).toEqual(["rl-tolerance"]);
    expect(world.blocksAt("kingdom-of-france", at(1700), "religion-law")).toEqual(["rl-enforced"]);
  });

  it("finds faiths by doctrine, and fills government types from presets", () => {
    const married = world
      .all()
      .filter((e) => world.matches(e, { hasBlock: { blocks: ["clergy-married"] } }, at(1600)))
      .map((e) => e.id)
      .sort();
    // Own picks and inherited ones: Anglicans and Lutherans marry, so do the Orthodox; Catholics do not.
    expect(married).toEqual(
      expect.arrayContaining([
        "anglicanism",
        "calvinism",
        "eastern-orthodoxy",
        "protestantism",
        "sunni-islam",
      ]),
    );
    expect(married).not.toContain("catholicism");
    expect(married).not.toContain("theravada");
    expect(world.blocksAt("feudal-monarchy", at(1600)).sort()).toEqual([
      "gov-monarchy",
      "ps-feudal",
      "sel-hereditary",
    ]);
    expect(world.blocksAt("christianity", at(1600), "virtue").sort()).toEqual([
      "chaste",
      "generous",
      "humble",
    ]);
  });

  it("gives people dated traits", () => {
    expect(world.blocksAt("galileo", at(1630), "health")).toEqual([]);
    expect(world.blocksAt("galileo", at(1640), "health")).toEqual(["blind"]);
  });
});

describe("Julian and Gregorian dates", () => {
  it("knows Shakespeare and Cervantes did not die on the same day", () => {
    const shakespeare = world.require("shakespeare").time!.end!;
    const cervantes = world.require("cervantes").time!.end!;
    expect(formatSpan(world.require("shakespeare").timeEnd!, earth)).toBe("23 April 1616");
    expect(formatSpan(world.require("cervantes").timeEnd!, earth)).toBe("22 April 1616");
    expect((shakespeare - cervantes) / 86400).toBe(11);
  });

  it("skips ten days at the Gregorian reform", () => {
    const reform = world.require("gregorian-reform").timeStart!;
    expect(formatSpan(reform, earth, { calendarId: "julian" })).toBe("5 October 1582");
    expect(formatSpan(reform, earth)).toBe("15 October 1582");
  });

  it("places Lepanto on 7 October 1571 in the Julian calendar", () => {
    expect(formatSpan(world.require("battle-of-lepanto").timeStart!, earth)).toBe("7 October 1571");
    expect(formatSpan(world.require("battle-of-lepanto").timeStart!, earth, { calendarId: "standard" })).toBe(
      "17 October 1571",
    );
  });
});

describe("chronology at Europe scale", () => {
  const range = { from: at(1500), to: at(1700) };

  it("shows only the major events for the whole continent", () => {
    const r = world.eventsInScope({ ...range, scope: "europe" });
    expect(r.threshold).toBe(7);
    const shown = ids(r.events);
    expect(shown).toEqual(
      expect.arrayContaining(["battle-of-lepanto", "battle-of-vienna", "thirty-years-war"]),
    );
    expect(shown).not.toContain("battle-of-pavia");
    expect(r.hiddenCount).toBeGreaterThan(20);
  });

  it("shows more detail when zoomed on Italy", () => {
    const r = world.eventsInScope({ ...range, scope: "italy" });
    expect(r.threshold).toBe(5);
    expect(ids(r.events)).toEqual(
      expect.arrayContaining(["battle-of-pavia", "sack-of-rome", "council-of-trent"]),
    );
    expect(ids(r.events)).not.toContain("battle-of-vienna");
  });

  it("nests battles inside their wars", () => {
    expect(world.subEventsOf("thirty-years-war")).toEqual(
      expect.arrayContaining(["defenestration-of-prague", "battle-of-white-mountain", "battle-of-lutzen"]),
    );
    expect(world.subEventsOf("eighty-years-war")).toContain("act-of-abjuration");
  });

  it("puts Galileo's trial in Rome and Rome in Italy", () => {
    expect(world.locationOf("trial-of-galileo")).toBe("rome");
    expect(world.isInsideAt("rome", "italy", at(1633))).toBe(true);
  });
});

describe("transitions in Europe", () => {
  it("merges Poland and Lithuania at Lublin and partitions the Commonwealth", () => {
    const origin = world.originOf("polish-lithuanian-commonwealth")!;
    expect(origin.kind).toBe("merger");
    expect(ids(origin.before.map((s) => ({ id: s.entry })))).toEqual([
      "grand-duchy-of-lithuania",
      "kingdom-of-poland",
    ]);
    expect(world.fateOf("polish-lithuanian-commonwealth")?.kind).toBe("partition");
  });

  it("lets France absorb Brittany and carry on", () => {
    const changes = world.transitionsOf("kingdom-of-france").map((x) => `${x.transition.kind}:${x.role}`);
    expect(changes).toContain("absorption:gained");
    expect(world.fateOf("kingdom-of-france")).toBeUndefined();
  });

  it("lets the Dutch break away while Spain carries on", () => {
    expect(world.originOf("dutch-republic")?.kind).toBe("breakaway");
    expect(world.transitionsOf("spain").map((x) => x.role)).toContain("lost");
  });
});
