import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-people-banks-"));
const app = buildApp({ worldsDir });
const standard = compileCalendar(GREGORIAN_STANDARD);
const t = (year: number) => fromCalendarDate({ year }, standard);

async function call<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown) {
  const res = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
  return { status: res.statusCode, body: (res.body ? res.json() : undefined) as T };
}

let W = "";
const u = (path: string) => `/api/worlds/${W}${path}`;
const entry = async (id: string, type: string, time: string, extra: object = {}) => {
  const res = await call("POST", u("/entries"), {
    id,
    type,
    title: id[0]!.toUpperCase() + id.slice(1),
    time,
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
};
const pick = async (body: object) => {
  const res = await call("POST", u("/picks"), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const view = async (id: string, year: number) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body;
const slotOf = (blocks: any, id: string) =>
  blocks.groups.flatMap((g: any) => g.slots).find((s: any) => s.slot.id === id);
const codes = (blocks: any) => blocks.issues.map((i: any) => i.code).sort();

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Banks" })).body.id;
  await entry("serra", "person", "1100..1190");
  await entry("odo", "person", "1120..1200");
  await entry("realm", "state", "1000..");
});
afterAll(() => app.close());

describe("natures and callings", () => {
  it("makes a person Mortal until they pick a nature, and opens a nature's banks with it", async () => {
    let v = (await view("serra", 1150)).blocks;
    expect(slotOf(v, "nature").default.name).toBe("Mortal");
    expect(v.held).toContain("nature-mortal");
    expect(slotOf(v, "divine-domain")).toBeUndefined();
    expect(slotOf(v, "clergy-rank")).toBeUndefined();

    await pick({ entry: "serra", block: "nature-mortal", time: "..1160" });
    await pick({ entry: "serra", block: "nature-undead", time: "1160.." });
    v = (await view("serra", 1170)).blocks;
    expect(slotOf(v, "nature").default).toBeNull();
    expect(slotOf(v, "undead-need")).toBeDefined();
    expect(slotOf(v, "undead-need").slot.opensWith).toEqual(["Undead"]);
    // A bank of the Undead, picked for a date when Serra was still Mortal, is flagged.
    await pick({ entry: "serra", block: "need-blood", time: "1150..1155" });
    v = (await view("serra", 1170)).blocks;
    expect(codes(v)).toEqual(["closed-slot"]);
    // Suggestions follow the nature held at the date.
    const lib = (await call("GET", u("/library"))).body;
    expect(lib.blocks.find((b: any) => b.id === "weak-sunlight").suggestedWith).toContain("nature-undead");
  });

  it("checks callings against the rest of the world: reigns, spouses, needs and conflicts", async () => {
    await pick({ entry: "odo", block: "calling-ruler", time: "1150..1180" });
    let v = (await view("odo", 1160)).blocks;
    expect(v.issues.map((i: any) => i.message)).toEqual([
      "Ruler: holds no reign or office during these dates",
    ]);
    expect(slotOf(v, "power-gained")).toBeDefined();
    const reign = await call("POST", u("/reigns"), { polity: "realm", rulers: ["odo"], time: "1150..1180" });
    expect(reign.status, JSON.stringify(reign.body)).toBe(201);
    expect((await view("odo", 1160)).blocks.issues).toEqual([]);

    await pick({ entry: "odo", block: "calling-clergy", time: "1185.." });
    await pick({ entry: "odo", block: "vow-celibacy", time: "1185.." });
    await call("POST", u("/partnerships"), {
      a: "odo",
      b: "serra",
      forms: [{ value: "married" }],
      time: "1140..",
    });
    v = (await view("odo", 1190)).blocks;
    expect(v.issues.map((i: any) => i.message)).toEqual(["Celibacy: has a partner (Serra) at the same time"]);

    // Archmage-class needs the Mage calling; a vow of poverty does not go with great wealth.
    await pick({ entry: "odo", block: "aptitude-archmage" });
    await pick({ entry: "odo", block: "vow-poverty", time: "1185.." });
    await pick({ entry: "odo", block: "wealth-vastly-rich" });
    expect(codes((await view("odo", 1190)).blocks)).toEqual([
      "incompatible",
      "requirement-unmet",
      "rule-broken",
    ]);
  });

  it("keeps levels on picks: a skill's tier, an ambition's status", async () => {
    await pick({ entry: "serra", block: "skill-healing", level: "Master" });
    const bad = await call("POST", u("/picks"), { entry: "serra", block: "skill-archery", level: "Grand" });
    expect(bad.status).toBe(400);
    expect(bad.body.message ?? bad.body.error).toMatch(/Novice/);
    const s = slotOf((await view("serra", 1150)).blocks, "skill");
    expect(s.slot.levels).toEqual(["Novice", "Trained", "Skilled", "Master", "Legendary"]);
    expect(s.picks[0].level).toBe("Master");
  });

  it("marks writer-only banks and fills a person from a preset", async () => {
    await entry("tib", "person", "1100..1160");
    const v = (await view("tib", 1150)).blocks;
    expect(slotOf(v, "life-archetype").slot.authorOnly).toBe(true);
    expect(v.presets.map((p: any) => p.id)).toContain("village-healer");
    const res = await call("POST", u("/entries/tib/apply-preset"), { preset: "village-healer" });
    expect(res.status).toBe(201);
    const after = (await view("tib", 1150)).blocks;
    expect(slotOf(after, "calling").picks.map((p: any) => p.block.id)).toEqual(["calling-worker"]);
    expect(after.issues).toEqual([]);
  });

  it("opens a nature or calling's own fields once it is picked", async () => {
    const keys = async (id: string) => (await view(id, 1150)).fields.map((f: any) => f.key);
    expect(await keys("tib")).toContain("employer");
    expect(await keys("tib")).toContain("burial_place");
    expect(await keys("tib")).not.toContain("turned_by");
    expect(await keys("serra")).toContain("turned_by");
    const turned = (await view("serra", 1150)).fields.find((f: any) => f.key === "turned_by");
    expect(turned.section).toBe("Undead");
    const state = (await call("GET", u("/entries/serra"))).body;
    expect(state.held).toContain("nature-undead");
  });

  it("lists people by what they hold, Mortal by default included", async () => {
    const list = async (q: string) =>
      (await call("GET", u(`/entries?type=person&${q}`))).body.items.map((e: any) => e.id).sort();
    expect(await list("block=nature-undead")).toEqual(["serra"]);
    expect(await list("block=nature-mortal")).toEqual(["odo", "serra", "tib"]);
    expect(await list(`block=nature-mortal&at=${t(1170)}`)).toEqual(["odo"]);
    expect(await list("block=calling-ruler,calling-worker")).toEqual(["odo", "tib"]);
    expect(await list("block=calling-ruler&block=calling-clergy")).toEqual(["odo"]);
  });
});

describe("older worlds", () => {
  it("moves the old traits into their families, makes gods Divine and turns cause of death into a pick", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-people-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 8));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('person', 'Person', 'person');
      INSERT INTO entry_types (id, name, family, parent) VALUES ('deity', 'Deity', 'person', 'person');
      INSERT INTO slots (id, name, applies_to, grp, mode, soft_limit, from_slots, sort) VALUES
        ('personality', 'Personality', '["person"]', 'Traits', 'many', 3, '[]', 70),
        ('congenital', 'Congenital', '["person"]', 'Traits', 'many', NULL, '[]', 71);
      INSERT INTO field_defs (type, key, label, kind, time_varying, options, sort)
        VALUES ('person', 'death_cause', 'Cause of death', 'choice', 0, '["Natural","Executed"]', 6);
      INSERT INTO entries (id, type, title, summary, importance, status, created_at, updated_at)
        VALUES ('thun', 'deity', 'Thun', '', 3, 'canon', 'x', 'x'),
               ('ada', 'person', 'Ada', '', 3, 'canon', 'x', 'x');
      INSERT INTO field_values (entry_id, field, value) VALUES ('ada', 'death_cause', '"Executed"');
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1'), ('blocks-seeded', '1');
    `);
    old.close();
    const w = WorldDb.open(file);
    const slots = new Map(w.blocks.slots().map((s) => [s.id, s]));
    expect(slots.get("congenital")).toMatchObject({ name: "Inborn traits", group: "Body" });
    expect(slots.get("personality")).toMatchObject({ group: "Mind" });
    expect(slots.get("nature")?.default).toBe("nature-mortal");
    const picks = w.blocks.picks();
    expect(picks.map((p) => [p.entry, p.block])).toEqual(
      expect.arrayContaining([
        ["thun", "nature-divine"],
        ["ada", "death-execution"],
      ]),
    );
    expect(w.fieldsFor("person").map((f) => f.key)).not.toContain("death_cause");
    expect(w.fieldsFor("person").find((f) => f.key === "turned_by")?.when).toEqual(["nature-undead"]);
    // The Deity type is gone: Thun is a Person of the Divine nature.
    expect(w.types().some((x) => x.id === "deity")).toBe(false);
    expect(w.getEntry("thun").type).toBe("person");
    w.close();
  });
});
