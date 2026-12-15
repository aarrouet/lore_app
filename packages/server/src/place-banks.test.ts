import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-place-banks-"));
const app = buildApp({ worldsDir });
const standard = compileCalendar(GREGORIAN_STANDARD);
const t = (year: number) => fromCalendarDate({ year }, standard);

async function call<T = any>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: unknown,
) {
  const res = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
  return { status: res.statusCode, body: (res.body ? res.json() : undefined) as T };
}

let W = "";
const u = (path: string) => `/api/worlds/${W}${path}`;
const entry = async (id: string, type: string, parent?: string) => {
  const res = await call("POST", u("/entries"), {
    id,
    type,
    title: id[0]!.toUpperCase() + id.slice(1),
    time: "0..",
    ...(parent ? { parents: [{ parent }] } : {}),
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
};
const pick = async (body: object) => {
  const res = await call("POST", u("/picks"), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const blocks = async (id: string, year = 100) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body.blocks;
const slotOf = (b: any, id: string) =>
  b.groups.flatMap((g: any) => g.slots).find((s: any) => s.slot.id === id);
const current = (b: any, id: string) =>
  (slotOf(b, id)?.picks ?? []).filter((p: any) => p.current).map((p: any) => p.block.id);

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Places" })).body.id;
  await entry("aeloria", "world");
  await entry("vale", "region", "aeloria");
  await entry("harrow", "city", "vale");
  await entry("keep", "building", "harrow");
  await entry("hall", "room", "keep");
  await entry("tarn", "sea", "aeloria");
  await entry("old-fort", "ruin", "vale");
});
afterAll(() => app.close());

describe("forms and functions", () => {
  it("gives each place the form, map tier and shape its type proposes", async () => {
    const h = await blocks("harrow");
    expect(current(h, "form")).toEqual(["form-settlement"]);
    expect(current(h, "map-tier")).toEqual(["map-tier-settlement"]);
    expect(current(h, "shape")).toEqual(["shape-point"]);
    expect(slotOf(h, "size-tier")).toBeDefined();
    expect(slotOf(h, "water-type")).toBeUndefined();
    const ruin = await blocks("old-fort");
    expect(current(ruin, "form")).toEqual(["form-structure"]);
    expect(current(ruin, "condition")).toEqual(["condition-ruined"]);
    expect(slotOf(await blocks("tarn"), "water-type")).toBeDefined();
    expect((await blocks("hall")).issues).toEqual([]);
  });

  it("warns about a place in the wrong kind of parent, and a port far from water", async () => {
    await entry("closet", "room", "vale");
    expect((await blocks("closet")).issues.map((i: any) => i.message)).toEqual([
      "Room: a Room usually sits inside a Structure, Underground, Mobile or Room; Vale is a Landform",
    ]);
    await pick({ entry: "harrow", block: "function-port", time: "50.." });
    expect((await blocks("harrow")).issues.map((i: any) => i.code)).toEqual(["rule-broken"]);
    await pick({ entry: "vale", block: "terrain-coast" });
    expect((await blocks("harrow")).issues).toEqual([]);
    // A port function opens the port banks, and goods come from the merchants' bank.
    const h = await blocks("harrow");
    expect(slotOf(h, "port-class")).toBeDefined();
    expect(slotOf(h, "goods").slot.from).toEqual(["trade-good"]);
    await pick({ entry: "harrow", block: "good-salt", slot: "goods" });
  });

  it("lets climate and terrain flow down the tree, but not a ruin's condition", async () => {
    await pick({ entry: "vale", block: "climate-temperate" });
    await pick({ entry: "vale", block: "condition-declining" });
    const k = await blocks("keep");
    expect(slotOf(k, "place-climate").inherited.from.id).toBe("vale");
    expect(slotOf(k, "place-climate").inherited.blocks.map((b: any) => b.id)).toEqual(["climate-temperate"]);
    expect(slotOf(k, "condition")?.inherited ?? null).toBeNull();
  });

  it("flags a dwelling that is sealed, and fills a place from a preset", async () => {
    await pick({ entry: "keep", block: "function-dwelling" });
    await pick({ entry: "keep", block: "access-sealed" });
    expect((await blocks("keep")).issues.map((i: any) => i.code)).toEqual(["incompatible"]);
    await entry("cove", "place", "aeloria");
    const res = await call("POST", u("/entries/cove/apply-preset"), { preset: "pirate-cove" });
    expect(res.status).toBe(201);
    const c = await blocks("cove");
    expect(current(c, "function").sort()).toEqual(["function-lair", "function-port"]);
    expect(c.issues).toEqual([]);
  });

  it("opens the fields of a form and function, and lists places by bank", async () => {
    const keys = (await call("GET", u(`/entries/harrow/view?t=${t(100)}`))).body.fields.map(
      (f: any) => f.key,
    );
    expect(keys).toEqual(expect.arrayContaining(["founders", "waters"]));
    expect(keys).not.toContain("mouth");
    const list = async (q: string) =>
      (await call("GET", u(`/entries?type=place&${q}`))).body.items.map((e: any) => e.id).sort();
    expect(await list("block=form-structure")).toEqual(["keep", "old-fort"]);
    expect(await list("block=condition-ruined,condition-declining")).toEqual(["old-fort", "vale"]);
  });
});

describe("natures and forms in place of the old types", () => {
  it("takes old type ids as shorthands, and makes entries of a chosen form", async () => {
    const types = (await call("GET", u(""))).body.types.map((x: any) => x.id);
    expect(types).not.toContain("city");
    expect(types).not.toContain("character");
    expect((await call("GET", u("/entries/harrow"))).body.type).toBe("place");
    // A new place made with the Settlement form is drawn like a city.
    const res = await call("POST", u("/entries"), {
      id: "brin",
      type: "place",
      kind: "form-settlement",
      title: "Brin",
      time: "0..",
      parents: [{ parent: "vale" }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const b = await blocks("brin");
    expect(current(b, "form")).toEqual(["form-settlement"]);
    expect(current(b, "shape")).toEqual(["shape-point"]);
    const bad = await call("POST", u("/entries"), { type: "place", kind: "nature-divine", title: "X" });
    expect(bad.status).toBe(400);
    const god = await call("POST", u("/entries"), {
      type: "person",
      kind: "nature-divine",
      title: "Sol",
      time: "0..",
    });
    expect(god.status, JSON.stringify(god.body)).toBe(201);
    // The sidebar counts people by nature and places by form.
    const counts = (await call("GET", u("/counts/profile"))).body;
    expect(counts["form-settlement"]).toBe(2);
    expect(counts["nature-divine"]).toBe(1);
    expect(counts["form-room"]).toBe(2);
  });
});

describe("older worlds", () => {
  it("gives an older world the place banks and its places their forms", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-places-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 8));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('place', 'Place', 'place');
      INSERT INTO entry_types (id, name, family, parent) VALUES ('city', 'City', 'place', 'place');
      INSERT INTO entries (id, type, title, summary, importance, status, created_at, updated_at)
        VALUES ('ys', 'city', 'Ys', '', 3, 'canon', 'x', 'x');
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1'), ('blocks-seeded', '1');
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.blocks.slots().find((s) => s.id === "form")?.default).toBe("form-landform");
    expect(
      w.blocks
        .picks("WHERE entry_id = 'ys'")
        .map((p) => p.block)
        .sort(),
    ).toEqual(["form-settlement", "map-tier-settlement", "shape-point"]);
    expect(w.fieldsFor("place").find((f) => f.key === "founders")?.when).toEqual(["form-settlement"]);
    // The City type is gone: Ys is a Place of the Settlement form.
    expect(w.types().some((x) => x.id === "city")).toBe(false);
    expect(w.getEntry("ys").type).toBe("place");
    w.close();
  });
});

describe("entry fields link the right kind of entry", () => {
  it("refuses a group as a place of death, and lists burial grounds first", async () => {
    await entry("ada", "person");
    await entry("kin", "dynasty");
    await entry("barrow", "place", "vale");
    await pick({ entry: "barrow", block: "function-burial" });
    const set = (field: string, to: string) =>
      call("PATCH", u("/entries/ada"), { fields: [{ field, value: { entry: to } }] });
    expect((await set("death_place", "kin")).body.error).toMatch(/Place of death must be a place/);
    expect((await set("death_place", "harrow")).status).toBe(200);
    expect((await set("languages", "harrow")).body.error).toMatch(/must be a language/);
    // A burial place: burial grounds first, any place on request; nothing typed yet.
    const search = async (q: string) =>
      (await call("GET", u(`/search?${q}`))).body.hits.map((h: any) => h.id).sort();
    expect(await search("types=place&blocks=function-burial")).toEqual(["barrow"]);
    expect(await search("types=place")).toEqual(expect.arrayContaining(["barrow", "harrow", "vale"]));
    expect(await search("q=har&types=person")).toEqual([]);
    // The field says what it takes.
    const def = (await call("GET", u(""))).body.fields.find((f: any) => f.key === "burial_place");
    expect(def).toMatchObject({ targets: ["place"], prefer: ["function-burial"] });
  });

  it("turns titles written as text into Title entries in older worlds", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-titles-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 9));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('person', 'Person', 'person'), ('place', 'Place', 'place');
      INSERT INTO field_defs (type, key, label, kind, time_varying, options, sort)
        VALUES ('person', 'titles', 'Titles', 'text', 1, NULL, 1), ('place', 'climate', 'Climate', 'text', 0, NULL, 20);
      INSERT INTO entries (id, type, title, summary, importance, status, created_at, updated_at, start_kind)
        VALUES ('ada', 'person', 'Ada', '', 3, 'canon', 'x', 'x', 'beginning'),
               ('bo', 'person', 'Bo', '', 3, 'canon', 'x', 'x', 'beginning'),
               ('ys', 'place', 'Ys', '', 3, 'canon', 'x', 'x', 'beginning');
      INSERT INTO field_values (entry_id, field, value) VALUES
        ('ada', 'titles', '"Queen of Ys"'), ('bo', 'titles', '"queen of ys"'), ('ys', 'climate', '"Drowned"');
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1'), ('blocks-seeded', '1');
    `);
    old
      .prepare("INSERT INTO calendars (id, definition, sort) VALUES (?, ?, 0)")
      .run(GREGORIAN_STANDARD.id, JSON.stringify(GREGORIAN_STANDARD));
    old.close();
    const w = WorldDb.open(file);
    const [a, b] = ["ada", "bo"].map((id) => w.entryState(id).fields[0]!.value as { entry: string });
    expect(a!.entry).toBe(b!.entry);
    expect(w.getEntry(a!.entry)).toMatchObject({ type: "title", title: "Queen of Ys" });
    const climate = w.fieldsFor("place").find((f) => f.key === "climate")!;
    expect(climate.kind).toBe("choice");
    expect(climate.options).toEqual(expect.arrayContaining(["Temperate", "Drowned"]));
    w.close();
  });
});
