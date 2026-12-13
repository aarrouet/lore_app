/**
 * Feature tests on Earth's religions: families, religions and faiths, the doctrines faiths
 * inherit from their religion, and the schisms, mergers and blends between them.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SLOTS, WorldIndex, fromCalendarDate } from "@lore/core";
import { loadEarth } from "./index.js";

const earth = loadEarth({ upTo: "2-europe" });
const world = new WorldIndex(earth.data);
const standard = earth.calendars.get("standard")!;
/** Astronomical years: 0 is 1 BC, -999 is 1000 BC. */
const at = (year: number, month = 1, day = 1) => fromCalendarDate({ year, month, day }, standard);
const year = 365.2425 * 86400;

const faiths = world.all().filter((e) => world.typeIsA(e.type, "religion") && e.type !== "religion-family");
const alive = (type: string, t: number) =>
  world
    .all()
    .filter((e) => e.type === type && world.existsAt(e.id, t))
    .map((e) => e.id);
const religionSlots = DEFAULT_SLOTS.filter((s) => s.appliesTo.includes("religion")).map((s) => s.id);
const slotsAt = (id: string, t: number) => new Set(world.effectiveBlocksAt(id, t).map((x) => x.slot));
const blocks = (id: string, t: number, slot: string) =>
  world
    .effectiveBlocksAt(id, t)
    .filter((x) => x.slot === slot)
    .map((x) => x.block)
    .sort();

describe("religions over time", () => {
  it("has at least four religions, and more faiths, at every date from 1000 BC to today", () => {
    for (let y = -999; y <= 2026; y += 5) {
      expect(alive("religion", at(y)).length, `religions in ${y}`).toBeGreaterThanOrEqual(4);
      expect(alive("faith", at(y)).length, `faiths in ${y}`).toBeGreaterThanOrEqual(4);
    }
    expect(alive("religion", at(2000)).sort()).toEqual(
      expect.arrayContaining(["buddhism", "christianity", "hinduism", "islam", "judaism", "sikhism"]),
    );
  });

  it("fills every slot of every religion and faith, through what it inherits", () => {
    for (const e of faiths) {
      const start = e.time?.start ?? at(-999);
      const end = e.time?.end ?? at(2026);
      for (let t = start + year; t < end; t += 100 * year) {
        const have = slotsAt(e.id, t);
        const missing = religionSlots.filter((s) => !have.has(s));
        expect(missing, `${e.id}, ${Math.round((t - start) / year)} years after it began`).toEqual([]);
      }
    }
  });

  it("keeps the softer limits: three tenets, three virtues and three sins at most", () => {
    for (const e of faiths)
      for (const slot of ["tenet", "virtue", "sin"]) {
        const t = (e.time?.start ?? 0) + year;
        expect(blocks(e.id, t, slot).length, `${e.id} ${slot}`).toBeLessThanOrEqual(3);
      }
  });
});

describe("faiths inherit from their religion", () => {
  it("gives Calvinists the Christian virtues and Protestant doctrines they do not set themselves", () => {
    expect(blocks("calvinism", at(1600), "virtue")).toEqual(["chaste", "generous", "humble"]);
    expect(world.effectiveBlocksAt("calvinism", at(1600)).find((x) => x.slot === "virtue")?.from).toBe(
      "christianity",
    );
    expect(blocks("anabaptism", at(1600), "head-of-faith")).toEqual(["hof-none"]);
    expect(
      world.effectiveBlocksAt("anabaptism", at(1600)).find((x) => x.slot === "head-of-faith")?.from,
    ).toBe("protestantism");
  });

  it("lets a faith change one doctrine for a while and inherit it otherwise", () => {
    expect(blocks("methodism", at(1900), "faith-gender")).toEqual(["fg-male"]);
    expect(blocks("methodism", at(1960), "faith-gender")).toEqual(["fg-equal"]);
    expect(blocks("latter-day-saints", at(1860), "marriage-type")).toEqual(["mt-polygamous"]);
    expect(blocks("latter-day-saints", at(1900), "marriage-type")).toEqual(["mt-monogamous"]);
    expect(blocks("catholicism", at(1100), "clergy")).toEqual(["clergy-married"]);
    expect(blocks("catholicism", at(1600), "clergy")).toEqual(["clergy-celibate"]);
  });

  it("moves the Waldensians from Christianity into Protestantism in 1532", () => {
    expect(world.parentAt("waldensians", at(1500))).toBe("christianity");
    expect(world.parentAt("waldensians", at(1600))).toBe("protestantism");
    expect(blocks("waldensians", at(1600), "faith-organisation")).toEqual(["org-presbyterian"]);
  });

  it("finds a Shia Imam before the occultation and none after", () => {
    expect(blocks("shia-islam", at(800), "head-of-faith")).toEqual(["hof-spiritual"]);
    expect(blocks("shia-islam", at(900), "head-of-faith")).toEqual(["hof-none"]);
    // Sunnis have no head of their own: they follow Islam's caliphate until 1924.
    expect(blocks("sunni-islam", at(1900), "head-of-faith")).toEqual(["hof-temporal"]);
    expect(blocks("sunni-islam", at(1950), "head-of-faith")).toEqual(["hof-none"]);
  });
});

describe("schisms, mergers and blends", () => {
  it("splits the church at Chalcedon and again in 1054, with no side continuing the other", () => {
    expect(world.originOf("catholicism")?.kind).toBe("split");
    expect(world.originOf("eastern-orthodoxy")?.before.map((s) => s.entry)).toEqual([
      "chalcedonian-christianity",
    ]);
    expect(
      world
        .fateOf("early-christianity")
        ?.after.map((s) => s.entry)
        .sort(),
    ).toEqual(["chalcedonian-christianity", "oriental-orthodoxy"]);
    expect(alive("faith", at(1000))).toContain("chalcedonian-christianity");
    expect(alive("faith", at(1100))).not.toContain("chalcedonian-christianity");
  });

  it("traces the Catholic Church back to the religion of ancient Israel", () => {
    expect(world.lineage("catholicism").predecessors).toEqual([
      "chalcedonian-christianity",
      "early-christianity",
      "second-temple-judaism",
      "israelite-religion",
    ]);
    expect(world.lineage("israelite-religion").successors).toEqual([
      "second-temple-judaism",
      "rabbinic-judaism",
    ]);
  });

  it("records heresies as breakaways that leave the parent faith standing", () => {
    for (const [faith, parent] of [
      ["protestantism", "catholicism"],
      ["anglicanism", "catholicism"],
      ["old-believers", "eastern-orthodoxy"],
      ["ahmadiyya", "sunni-islam"],
      ["druze", "ismailism"],
    ]) {
      const t = world.originOf(faith!);
      expect(t?.kind, faith).toBe("breakaway");
      expect(t?.before.map((s) => s.entry)).toEqual([parent]);
    }
  });

  it("merges the Greek and Roman gods, and absorbs Arianism and the Hussites", () => {
    expect(world.originOf("greco-roman-religion")?.kind).toBe("merger");
    expect(world.fateOf("greek-religion")?.after.map((s) => s.entry)).toEqual(["greco-roman-religion"]);
    expect(world.fateOf("arianism")?.kind).toBe("absorption");
    expect(world.fateOf("hussitism")?.after.map((s) => s.entry)).toEqual(["catholicism"]);
  });

  it("blends faiths that carry on into new ones", () => {
    const caoDai = world.originOf("cao-dai");
    expect(caoDai?.kind).toBe("syncretism");
    expect(caoDai?.before.map((s) => s.entry).sort()).toEqual([
      "catholicism",
      "mahayana",
      "neo-confucianism",
      "tianshi-dao",
    ]);
    expect(world.existsAt("catholicism", at(1930))).toBe(true);
    // Its three sources first, then theirs.
    expect(world.lineage("manichaeism").predecessors.slice(0, 3).sort()).toEqual([
      "early-christianity",
      "mahayana",
      "mazdaism",
    ]);
  });

  it("names holy sites and heads of faith", () => {
    expect(world.outgoingAt("jerusalem", "holy_site_of", at(1500)).sort()).toEqual([
      "christianity",
      "islam",
      "judaism",
    ]);
    expect(world.outgoingAt("henry-viii", "leader_of", at(1540))).toContain("anglicanism");
  });
});
