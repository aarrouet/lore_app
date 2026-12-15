import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-territory-"));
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
const cover = async (body: object) => {
  const res = await call("POST", u("/coverages"), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const territory = async (id: string, year: number) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body.territory;

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Aeloria" })).body.id;
  await entry("aeloria", "world", "0..");
  await entry("vale", "region", "0..", { parents: [{ parent: "aeloria" }] });
  await entry("amara", "city", "300..", { parents: [{ parent: "vale" }] });
  await entry("norvic", "state", "100..500");
  await entry("elden", "state", "100..");
  await entry("norvish", "culture", "0..");
  await entry("eldish", "culture", "0..");
});
afterAll(() => app.close());

describe("layers", () => {
  it("gives a new world the default layers", async () => {
    const world = (await call("GET", `/api/worlds/${W}`)).body;
    expect(world.layers.map((l: any) => l.id)).toEqual([
      "control",
      "claims",
      "culture",
      "religion",
      "language",
      "biome",
      "life",
      "resources",
      "magic",
      "organizations",
      "danger",
      "knowledge",
      "holdings",
    ]);
    expect(world.types.find((x: any) => x.id === "state")).toMatchObject({
      family: "polity",
      name: "Country",
    });
  });

  it("adds, edits and removes a layer of the world's own", async () => {
    const res = await call("POST", u("/layers"), { name: "Ley lines", strengths: ["nexus", "line"] });
    expect(res.body.id).toBe("ley-lines");
    await call("PUT", u("/layers/ley-lines"), {
      name: "Ley lines",
      strengths: ["nexus", "line", "echo"],
      inherits: false,
    });
    const layers = (await call("GET", u("/layers"))).body.items;
    expect(layers.at(-1)).toMatchObject({
      id: "ley-lines",
      strengths: ["nexus", "line", "echo"],
      inherits: false,
    });
    expect(
      (await call("POST", u("/layers"), { name: "Bad", strengths: ["a"], exclusive: ["b"] })).status,
    ).toBe(400);
    expect((await call("DELETE", u("/layers/ley-lines"))).body).toEqual({ removedCoverages: 0 });
  });
});

describe("coverages", () => {
  it("covers a place, and its city inherits it", async () => {
    await cover({ layer: "control", place: "vale", holder: "norvic", strength: "direct", time: "100..300" });
    await cover({ layer: "culture", place: "vale", holder: "norvish", strength: "major", share: 70 });
    await cover({ layer: "culture", place: "vale", holder: "eldish", strength: "minor", share: 30 });
    const vale = await territory("vale", 200);
    expect(vale.here.map((c: any) => [c.layer, c.holder.id, c.strength, c.share])).toEqual([
      ["control", "norvic", "direct", null],
      ["culture", "norvish", "major", 70],
      ["culture", "eldish", "minor", 30],
    ]);
    const amara = await territory("amara", 400);
    expect(amara.here.map((c: any) => [c.layer, c.holder.id, c.inheritedFrom?.id])).toEqual([
      ["culture", "norvish", "vale"],
      ["culture", "eldish", "vale"],
    ]);
  });

  it("splits a place into parts and lists a polity's territory", async () => {
    await cover({
      layer: "control",
      place: "vale",
      holder: "elden",
      strength: "direct",
      newZone: "North of the river",
      time: "301..",
    });
    await cover({
      layer: "control",
      place: "vale",
      holder: "norvic",
      strength: "direct",
      newZone: "South of the river",
      time: "301..450",
    });
    const vale = await territory("vale", 400);
    expect(vale.zones.map((z: any) => z.name)).toEqual(["North of the river", "South of the river"]);
    expect(
      vale.here.filter((c: any) => c.layer === "control").map((c: any) => [c.holder.id, c.zone?.name]),
    ).toEqual([
      ["elden", "North of the river"],
      ["norvic", "South of the river"],
    ]);
    const norvic = await territory("norvic", 400);
    expect(norvic.held.filter((c: any) => c.current).map((c: any) => [c.place.id, c.zone?.name])).toEqual([
      ["vale", "South of the river"],
    ]);
    expect(norvic.held).toHaveLength(2);
  });

  it("warns about shares above 100% and two direct rulers, without refusing them", async () => {
    const extra = await cover({
      layer: "culture",
      place: "vale",
      holder: "eldish",
      strength: "minor",
      share: 20,
      time: "600..",
    });
    const clash = await cover({
      layer: "control",
      place: "vale",
      holder: "elden",
      strength: "direct",
      time: "200..250",
    });
    const vale = await territory("vale", 200);
    expect(vale.issues.map((i: any) => i.code).sort()).toEqual(["exclusive-overlap", "over-100"]);
    expect(vale.issues.find((i: any) => i.code === "over-100").message).toContain("120%");
    expect((await territory("elden", 200)).issues.map((i: any) => i.code)).toEqual(["exclusive-overlap"]);
    await call("PUT", u(`/coverages/${clash}`), {
      layer: "control",
      place: "vale",
      holder: "elden",
      strength: "direct",
      certainty: "disputed",
      time: "200..250",
    });
    await call("DELETE", u(`/coverages/${extra}`));
    expect((await territory("vale", 200)).issues).toEqual([]);
    expect((await call("GET", u("/coverage-issues"))).body.items).toEqual([]);
  });

  it("refuses coverages that can never be right", async () => {
    const bad = (body: object) => call("POST", u("/coverages"), body);
    expect(
      (await bad({ layer: "control", place: "norvic", holder: "elden", strength: "direct" })).body.error,
    ).toMatch(/not a place/);
    expect(
      (await bad({ layer: "control", place: "vale", holder: "elden", strength: "mostly" })).body.error,
    ).toMatch(/choose one of/);
    expect((await bad({ layer: "nope", place: "vale", holder: "elden", strength: "direct" })).status).toBe(
      400,
    );
  });

  it("promotes a part to a place, moving its coverages", async () => {
    const vale = await territory("vale", 400);
    const north = vale.zones.find((z: any) => z.name === "North of the river").id;
    const res = await call("POST", u(`/zones/${north}/promote`), { type: "region", title: "Northvale" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const northvale = await territory(res.body.id, 400);
    expect(northvale.here.map((c: any) => [c.layer, c.holder.id, c.inheritedFrom?.id ?? null])).toEqual([
      ["control", "elden", null],
      ["culture", "norvish", "vale"],
      ["culture", "eldish", "vale"],
    ]);
    expect((await territory("vale", 400)).zones.map((z: any) => z.name)).toEqual(["South of the river"]);
    const view = (await call("GET", u(`/entries/${res.body.id}/view?t=${t(400)}`))).body;
    expect(view.breadcrumb.map((r: any) => r.id)).toEqual(["aeloria", "vale", res.body.id]);
  });

  it("exports and imports coverages and zones", async () => {
    const exported = (await call("GET", `/api/worlds/${W}/export`)).body;
    expect(exported.data.territory.coverages.length).toBeGreaterThan(4);
    const copy = await call("POST", "/api/worlds/import", { ...exported, name: "Copy" });
    expect(copy.status).toBe(201);
    const again = (await call("GET", `/api/worlds/${copy.body.id}/export`)).body;
    expect(again.data.territory).toEqual(exported.data.territory);
  });
});

describe("the Earth test world", () => {
  it("shows who held Hungary in 1600, part by part", async () => {
    const id = (await call("POST", "/api/worlds", { name: "Earth", template: "earth" })).body.id;
    const hungary = (await call("GET", `/api/worlds/${id}/entries/hungary/view?t=${t(1600)}`)).body.territory;
    expect(
      hungary.here.filter((c: any) => c.layer === "control").map((c: any) => [c.holder.id, c.zone?.name]),
    ).toEqual([
      ["kingdom-of-hungary", "Royal Hungary"],
      ["ottoman-empire", "Central Hungary"],
      ["habsburg-monarchy", "Royal Hungary"],
    ]);
    const france = (await call("GET", `/api/worlds/${id}/entries/kingdom-of-france/view?t=${t(1600)}`)).body;
    expect(france.breadcrumb.map((r: any) => r.id)).toEqual(["kingdom-of-france"]);
    expect(france.territory.held.filter((c: any) => c.current).map((c: any) => c.place.id)).toEqual([
      "france",
    ]);
    expect((await call("GET", `/api/worlds/${id}/coverage-issues`)).body.items).toEqual([]);
  });
});

describe("upgrading older world files", () => {
  it("moves countries out of the place tree and turns what they held into coverages", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 4));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('place', 'Place', 'place');
      INSERT INTO entry_types (id, name, family, parent) VALUES
        ('region', 'Region', 'place', 'place'), ('state', 'State', 'place', 'place'), ('city', 'City', 'place', 'place');
      INSERT INTO field_defs (type, key, label, kind, time_varying, sort) VALUES ('state', 'capital', 'Capital', 'entry', 1, 1);
      INSERT INTO relation_kinds (id, forward, reverse, category, symmetric) VALUES
        ('controls', 'controls', 'controlled by', 'political', 0);
      INSERT INTO entries (id, type, title, time_start, created_at, updated_at) VALUES
        ('world', 'place', 'World', 0, '', ''), ('vale', 'region', 'Vale', 0, '', ''),
        ('norvic', 'state', 'Norvic', 100, '', ''), ('amara', 'city', 'Amara', 300, '', ''),
        ('march', 'state', 'March', 200, '', '');
      INSERT INTO placements (entry_id, parent_id) VALUES
        ('vale', 'world'), ('norvic', 'world'), ('amara', 'norvic'), ('march', 'norvic');
      INSERT INTO relations (id, kind, from_id, to_id, note) VALUES ('r1', 'controls', 'norvic', 'vale', 'Since the conquest.');
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.types().find((x) => x.id === "state")).toMatchObject({
      family: "polity",
      parent: "polity",
      name: "Country",
    });
    expect(w.fieldsFor("state").map((f) => f.key)).toContain("capital");
    expect(w.db.prepare("SELECT entry_id, parent_id FROM placements ORDER BY entry_id").all()).toEqual([
      { entry_id: "amara", parent_id: "world" },
      { entry_id: "vale", parent_id: "world" },
    ]);
    // A polity inside a polity becomes a subject link.
    expect(w.db.prepare("SELECT kind, from_id, to_id FROM relations").all()).toEqual([]);
    expect(w.polity.subjects().map((s) => [s.subject, s.overlord, s.kind])).toEqual([
      ["march", "norvic", "vassal"],
    ]);
    expect(
      w.territory
        .coverages()
        .map((c) => [c.layer, c.place, c.holder, c.strength, c.note ?? null])
        .sort(),
    ).toEqual([
      ["control", "amara", "norvic", "direct", null],
      ["control", "vale", "norvic", "direct", "Since the conquest."],
    ]);
    expect(w.territory.layers()).toHaveLength(13);
    w.close();
    // Opening again changes nothing.
    const again = WorldDb.open(file);
    expect(again.territory.coverages()).toHaveLength(2);
    again.close();
  });
});
