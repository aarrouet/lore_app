import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  EMPTY_PEOPLE,
  GREGORIAN_STANDARD,
  WorldIndex,
  bodyFromMarkup,
  convertPersonRelations,
  fromCalendarDate,
} from "@lore/core";
import { loadEarth } from "@lore/fixtures";
import { blankWorld } from "./registry.js";
import { WorldDb } from "./world-db.js";
import { WORLD_MIGRATIONS, migrate } from "./schema.js";
import Database from "better-sqlite3";

const dir = mkdtempSync(join(tmpdir(), "lore-db-"));
let n = 0;
const fresh = () => WorldDb.open(join(dir, `w${n++}.db`));

const earth = loadEarth({ upTo: "1-world" });
const ref = new WorldIndex(earth.data);
// Family and friendships between people move from generic relations to the people model.
const people = new Set(
  earth.data.entries.filter((e) => ["character", "deity", "person"].includes(e.type)).map((e) => e.id),
);
let k = 0;
const converted = convertPersonRelations(
  earth.data.relations,
  (id) => people.has(id),
  () => `x${k++}`,
  EMPTY_PEOPLE,
);
const keptIds = new Set(converted.kept.map((r) => r.id));
const db = fresh();
db.importData(earth.data);
const standard = db.standardCalendar();
const at = (year: number, month = 1, day = 1) => fromCalendarDate({ year, month, day }, standard);

afterAll(() => db.close());

describe("importing and exporting", () => {
  it("stores every entry, relation, placement and value", () => {
    const count = (table: string) =>
      (db.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect(count("entries")).toBe(earth.data.entries.length);
    expect(count("relations")).toBe(converted.kept.length);
    expect(count("parentages")).toBe(converted.people.parentages.length);
    expect(count("partnerships")).toBe(converted.people.partnerships.length);
    expect(count("bonds")).toBe(converted.people.bonds.length);
    expect(count("role_links")).toBe(converted.people.roles.length);
    expect(converted.people.parentages.length).toBeGreaterThan(0);
    expect(count("placements")).toBe(earth.data.placements.length);
    expect(count("field_values")).toBe(earth.data.fieldValues.length);
    expect(count("event_details")).toBe(earth.data.events.length);
    expect(count("transitions")).toBe(earth.data.transitions.length);
  });

  it("exports exactly what was imported", () => {
    const out = db.exportData();
    const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    const sortedTags = (xs: typeof out.entries) => byId(xs).map((e) => ({ ...e, tags: [...e.tags].sort() }));
    expect(sortedTags(out.entries)).toEqual(sortedTags(earth.data.entries));
    expect(byId(out.relations)).toEqual(byId(converted.kept));
    const strip = (d: typeof out.people) => ({
      parentages: d.parentages.map(({ id: _id, ...p }) => p),
      partnerships: d.partnerships.map(({ id: _id, ...p }) => p),
      bonds: d.bonds.map(({ id: _id, ...b }) => b),
      roles: d.roles.map(({ id: _id, ...r }) => r),
    });
    expect(strip(out.people)).toEqual(strip(converted.people));
    expect(out.placements).toEqual(earth.data.placements);
    expect(out.calendars).toEqual(earth.data.calendars);
    expect(out.fieldValues).toEqual(earth.data.fieldValues);
    expect(byId(out.transitions)).toEqual(byId(earth.data.transitions));
  });

  it("refuses to import into a world that already has entries", () => {
    expect(() => db.importData(earth.data)).toThrow(/already has entries/);
  });
});

describe("SQL time queries agree with the reference implementation", () => {
  const years = [-400, -44, 1, 330, 476, 1066, 1453, 1500, 1750, 1900];
  it("for names and breadcrumbs of every entry at ten different years", () => {
    for (const year of years) {
      const t = at(year);
      for (const e of earth.data.entries) {
        expect(db.nameAt(e.id, t), `${e.id} in ${year}`).toBe(ref.nameAt(e.id, t));
        expect(db.breadcrumbAt(e.id, t), `${e.id} in ${year}`).toEqual(ref.breadcrumbAt(e.id, t));
      }
    }
  });

  it("for relations valid at a given year", () => {
    for (const year of years) {
      const t = at(year);
      for (const id of ["augustus", "cleopatra", "ottoman-empire", "italy", "mehmed-ii", "peter-the-great"]) {
        const sql = db
          .relationsAt(id, t)
          .map((r) => r.id)
          .sort();
        const mem = ref
          .relationsAt(id, t)
          .map((r) => r.id)
          .filter((x) => keptIds.has(x))
          .sort();
        expect(sql, `${id} in ${year}`).toEqual(mem);
      }
    }
  });

  it("for children of a place", () => {
    expect(
      db
        .childrenAt("china", at(1500))
        .map((c) => c.id)
        .sort(),
    ).toEqual(ref.childrenAt("china", at(1500)).sort());
  });
});

describe("entries", () => {
  const w = fresh();
  w.importData(blankWorld("Scratch"));

  it("creates, edits and lists entries", () => {
    const city = w.createEntry({
      id: "vel-amara",
      type: "city",
      title: "Vel Amara",
      time: "900..",
      summary: "White city",
      tags: ["Coastal"],
    });
    expect(city).toBe("vel-amara");
    const random = w.createEntry({ type: "character", title: "Aria", time: "1001.." });
    expect(random).toMatch(/^[0-9a-z]{26}$/);
    w.updateEntry(random, {
      importance: 5,
      time: "1001..1060",
      aliases: [{ name: "The Grey", time: "1040..1060" }],
    });
    const aria = w.getEntry(random);
    expect(aria.importance).toBe(5);
    expect(aria.time).toEqual({ start: at(1001), end: at(1061) });
    expect(w.nameAt(random, at(1050))).toBe("The Grey");
    expect(w.nameAt(random, at(1020))).toBe("Aria");
    expect(w.listEntries({ type: "place" }).items.map((e) => e.id)).toEqual(["vel-amara"]);
    expect(w.listEntries({ tag: "coastal" }).total).toBe(1);
    expect(w.listEntries({ title: "ari" }).items[0]?.title).toBe("Aria");
  });

  it("validates input with clear messages", () => {
    expect(() => w.createEntry({ type: "dragon", title: "X" })).toThrow(/Unknown type/);
    expect(() => w.createEntry({ id: "vel-amara", type: "city", title: "X" })).toThrow(/already exists/);
    expect(() => w.updateEntry("vel-amara", { time: "1900-02-29" })).toThrow(/Date: Day 29/);
    expect(() => w.updateEntry("vel-amara", { fields: [{ field: "population", value: "many" }] })).toThrow(
      /must be a number/,
    );
    expect(() => w.updateEntry("vel-amara", { fields: [{ field: "capital", value: "x" }] })).toThrow(
      /no field "capital"/,
    );
    expect(() =>
      w.updateEntry("vel-amara", { fields: [{ field: "climate", value: "Temperate", time: "1000..1100" }] }),
    ).toThrow(/does not change over time/);
    expect(() => w.updateEntry("vel-amara", { parents: [{ parent: "vel-amara" }] })).toThrow(/inside itself/);
    expect(() => w.updateEntry("vel-amara", { location: "vel-amara" })).toThrow(/Only events/);
    expect(() => w.updateEntry("nobody", { title: "X" })).toThrow(/No entry/);
  });

  it("refuses place cycles", () => {
    w.createEntry({
      id: "district",
      type: "district",
      title: "Old Port",
      time: "950..",
      parents: [{ parent: "vel-amara" }],
    });
    expect(() => w.updateEntry("vel-amara", { parents: [{ parent: "district" }] })).toThrow(/inside itself/);
    expect(w.breadcrumbAt("district", 0)).toEqual(["vel-amara", "district"]);
  });

  it("keeps time-varying field values", () => {
    w.createEntry({ id: "realm", type: "state", title: "Sunward Reach", time: "1000.." });
    w.updateEntry("realm", {
      fields: [
        { field: "capital", value: { entry: "vel-amara" }, time: "1000..1200" },
        { field: "government", value: "Monarchy" },
      ],
    });
    expect(w.entryState("realm").fields).toEqual([
      { field: "capital", value: { entry: "vel-amara" }, time: "1000..1200" },
      { field: "government", value: "Monarchy" },
    ]);
    expect(() => w.updateEntry("realm", { fields: [{ field: "government", value: "Anarchy" }] })).toThrow(
      /one of/,
    );
  });

  it("records links between pages and shows backlinks", () => {
    const body = bodyFromMarkup("Capital: [[vel-amara]]. Not yet written: [[ghost]].", () => undefined);
    w.updateEntry("realm", { body });
    expect(w.backlinks("vel-amara").map((b) => b.id)).toEqual(["realm"]);
    expect(w.backlinks("realm")).toEqual([]);
  });

  it("keeps a history of every change and can restore an old version", () => {
    w.updateEntry("vel-amara", { summary: "First version" });
    w.updateEntry("vel-amara", { summary: "Second version", tags: ["port"] });
    const revs = w.revisions("vel-amara");
    expect(revs.length).toBe(3);
    const old = revs.find((r) => w.revision("vel-amara", r.id).summary === "First version")!;
    w.restoreRevision("vel-amara", old.id);
    expect(w.getEntry("vel-amara").summary).toBe("First version");
    expect(w.getEntry("vel-amara").tags).toEqual(["coastal"]);
    expect(w.revisions("vel-amara").length).toBe(revs.length + 1);
  });

  it("deletes entries with their links", () => {
    w.deleteEntry("district");
    expect(w.exists("district")).toBe(false);
    expect(w.search("old port")).toEqual([]);
  });
});

describe("search", () => {
  it("finds by title, alias, summary and body, best match first", () => {
    expect(db.search("constantinople")[0]?.id).toBe("constantinople");
    expect(db.search("byzantium").map((h) => h.id)).toContain("constantinople");
    expect(db.search("tenochtitlan")[0]?.id).toBe("mexico-city");
    expect(db.search("sun king")[0]?.id).toBe("louis-xiv");
    expect(db.search("alex")[0]?.title).toMatch(/^Alexand/);
    expect(db.search("moved the capital").map((h) => h.id)).toContain("roman-empire");
  });

  it("ignores accents and punctuation", () => {
    expect(db.search("cortes")[0]?.id).toBe("hernan-cortes");
    expect(db.search("orleans!!")[0]?.id).toBe("orleans");
    expect(db.search("   ")).toEqual([]);
  });
});

describe("editing calendars", () => {
  const w = fresh();
  w.importData(loadEarth({ upTo: "1-world" }).data);

  it("keeps labels: dates typed in the edited calendar read the same afterwards", () => {
    const julian = w.calendars().find((c) => c.id === "julian")!;
    const before = w.entryState("fall-of-constantinople").time;
    const startBefore = w.getEntry("fall-of-constantinople").time!.start;
    const months = julian.months.map((m, i) => (i === 0 ? { ...m, days: 41 } : m));
    const { reencoded } = w.saveCalendar({ ...julian, months }, "keep-labels");
    expect(reencoded).toBeGreaterThan(10);
    expect(w.entryState("fall-of-constantinople").time).toBe(before);
    expect(w.getEntry("fall-of-constantinople").time!.start).not.toBe(startBefore);
  });

  it("keeps moments: the stored seconds do not move", () => {
    const julian = w.calendars().find((c) => c.id === "julian")!;
    const startBefore = w.getEntry("battle-of-hastings").time!.start;
    w.saveCalendar({ ...julian, name: "Old Style" }, "keep-moments");
    expect(w.getEntry("battle-of-hastings").time!.start).toBe(startBefore);
    expect(w.calendars().find((c) => c.id === "julian")!.name).toBe("Old Style");
  });

  it("adds a new calendar and refuses invalid ones", () => {
    const julian = w.calendars().find((c) => c.id === "julian")!;
    w.saveCalendar({ ...julian, id: "liturgical", name: "Liturgical" }, "keep-labels");
    expect(w.calendars().map((c) => c.id)).toContain("liturgical");
    expect(() => w.saveCalendar({ ...julian, weekdays: [] }, "keep-labels")).toThrow(/Invalid calendar/);
    expect(() => w.saveCalendar({ ...julian, id: "second", isStandard: true }, "keep-labels")).toThrow(
      /exactly one/,
    );
  });
});

describe("upgrading older world files", () => {
  it("moves 1-5 stars onto the ten-level importance scale", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 12));
    old
      .prepare("INSERT INTO calendars (id, definition) VALUES ('gregorian', ?)")
      .run(JSON.stringify(GREGORIAN_STANDARD));
    old.prepare("INSERT INTO entry_types (id, name, family) VALUES ('note', 'Note', 'meta')").run();
    const ins = old.prepare(
      "INSERT INTO entries (id, type, title, importance, created_at, updated_at) VALUES (?, 'note', ?, ?, '', '')",
    );
    [1, 2, 3, 4, 5].forEach((stars) => ins.run(`n${stars}`, `N${stars}`, stars));
    old.close();
    const upgraded = WorldDb.open(file);
    expect([1, 2, 3, 4, 5].map((n) => upgraded.entryState(`n${n}`).importance)).toEqual([2, 4, 5, 7, 9]);
    upgraded.close();
  });

  it("adds relation persistence to a world saved before it existed", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 1));
    old
      .prepare(
        "INSERT INTO relation_kinds (id, forward, reverse, category, symmetric) VALUES (?, ?, ?, ?, ?)",
      )
      .run("parent_of", "parent of", "child of", "family", 0);
    old
      .prepare(
        "INSERT INTO relation_kinds (id, forward, reverse, category, symmetric) VALUES (?, ?, ?, ?, ?)",
      )
      .run("friend_of", "friend of", "friend of", "social", 1);
    old.close();

    const upgraded = WorldDb.open(file);
    const kinds = Object.fromEntries(upgraded.relationKinds().map((k) => [k.id, k.persistence]));
    expect(kinds).toEqual({ parent_of: "permanent", friend_of: "lasting" });
    upgraded.close();
  });
});
