import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-blocks-"));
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
const post = async (path: string, body: object) => {
  const res = await call("POST", u(path), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const blocks = async (id: string, year: number) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body.blocks;

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Aeloria" })).body.id;
  await entry("aeloria", "world", "0..");
  await entry("vale", "region", "0..", { parents: [{ parent: "aeloria" }] });
  await entry("peaks", "mountains", "0..", { parents: [{ parent: "vale" }] });
  await entry("norvish", "culture", "0..");
  await entry("eldish", "culture", "0..");
  await entry("aria", "person", "120..180");
  await entry("sun", "religion", "0..");
});
afterAll(() => app.close());

const slot = (view: any, id: string) =>
  view.groups.flatMap((g: any) => g.slots).find((s: any) => s.slot.id === id);
const current = (view: any, id: string) =>
  slot(view, id)
    .picks.filter((p: any) => p.current)
    .map((p: any) => p.block.id);

describe("the library", () => {
  it("gives a new world the starting library, and lets you write your own block", async () => {
    const lib = (await call("GET", u("/library"))).body;
    expect(lib.slots.length).toBeGreaterThanOrEqual(30);
    expect(lib.blocks.length).toBeGreaterThanOrEqual(200);
    expect(lib.presets.map((p: any) => p.id)).toContain("feudal-monarchy");
    const id = await post("/blocks", {
      name: "Sky watchers",
      meaning: "They read omens in the stars.",
      slot: "tradition",
      kind: "ritual",
      incompatible: ["trad-pacifists"],
    });
    expect(id).toBe("sky-watchers");
    await call("PUT", u(`/blocks/${id}`), {
      name: "Star readers",
      meaning: "They read omens in the stars.",
      slot: "tradition",
      hidden: true,
    });
    const again = (await call("GET", u("/library"))).body.blocks.find((b: any) => b.id === id);
    expect(again).toMatchObject({ name: "Star readers", hidden: true, used: 0 });
  });
});

describe("picks", () => {
  it("shows only the slots of the entry's type, with dated picks", async () => {
    await post("/picks", { entry: "norvish", block: "norm-monogamy", time: "..1310" });
    await post("/picks", { entry: "norvish", block: "norm-polygyny", time: "1310.." });
    expect(current(await blocks("norvish", 1200), "marriage-norm")).toEqual(["norm-monogamy"]);
    expect(current(await blocks("norvish", 1400), "marriage-norm")).toEqual(["norm-polygyny"]);
    expect((await blocks("norvish", 1400)).issues).toEqual([]);
    const groups = (await blocks("aria", 150)).groups.map((g: any) => g.group);
    expect(groups).toEqual(["Traits"]);
    expect((await call("GET", u(`/entries/vale/view?t=${t(1)}`))).body.blocks).toBeNull();
  });

  it("refuses a block in the wrong slot or on the wrong entry, and warns about the rest", async () => {
    expect((await call("POST", u("/picks"), { entry: "aria", block: "ethos-warlike" })).status).toBe(400);
    expect((await call("POST", u("/picks"), { entry: "norvish", block: "brave" })).status).toBe(400);
    await post("/picks", { entry: "aria", block: "brave", time: "140..170" });
    await post("/picks", { entry: "aria", block: "craven", time: "160..180" });
    expect((await blocks("aria", 150)).issues.map((i: any) => i.code)).toEqual(["incompatible"]);
    // A faith's virtues are personality traits.
    await post("/picks", { entry: "sun", block: "humble", slot: "virtue" });
    expect(current(await blocks("sun", 1), "virtue")).toEqual(["humble"]);
  });

  it("shows an unmet requirement without blocking, until the culture covers mountains", async () => {
    const id = await post("/picks", { entry: "eldish", block: "trad-highlanders" });
    const before = slot(await blocks("eldish", 1), "tradition").picks.find((p: any) => p.id === id);
    expect(before.unmet).toBe(true);
    await post("/coverages", { layer: "culture", place: "vale", holder: "eldish", strength: "dominant" });
    const after = slot(await blocks("eldish", 1), "tradition").picks.find((p: any) => p.id === id);
    expect(after.unmet).toBe(false);
  });
});

describe("presets, copies and comparing", () => {
  it("fills a government type from a preset", async () => {
    await entry("feudal", "government", "0..");
    const res = await call("POST", u("/entries/feudal/apply-preset"), { preset: "feudal-monarchy" });
    expect(res.status).toBe(201);
    const v = await blocks("feudal", 1);
    expect(current(v, "government-family")).toEqual(["gov-monarchy"]);
    expect(current(v, "power-structure")).toEqual(["ps-feudal"]);
    expect(v.presets.map((p: any) => p.id)).toContain("merchant-republic");
  });

  it("starts a culture from another one, then compares them slot by slot", async () => {
    await post("/picks", { entry: "norvish", block: "ethos-courtly" });
    await post("/picks", { entry: "norvish", block: "trad-chivalry" });
    await entry("coastal", "culture", "1000..");
    const copied = await call("POST", u("/entries/coastal/copy-picks"), { from: "norvish", at: t(1400) });
    expect(copied.body.ids).toHaveLength(3);
    await post("/picks", { entry: "coastal", block: "trad-seafarers" });
    const cmp = (await call("GET", u(`/compare?a=norvish&b=coastal&t=${t(1400)}`))).body;
    expect(cmp.rows.map((r: any) => [r.slot.id, r.same])).toEqual([
      ["ethos", true],
      ["tradition", false],
      ["marriage-norm", true],
    ]);
    expect(cmp.rows[1].b.map((x: any) => x.name)).toEqual(["Code of chivalry", "Seafarers"]);
  });

  it("deletes a block with its picks", async () => {
    const res = await call("DELETE", u("/blocks/trad-chivalry"));
    expect(res.body.removedPicks).toBe(2);
    expect(current(await blocks("norvish", 1400), "tradition")).toEqual([]);
  });
});

describe("Earth and older worlds", () => {
  it("brings Earth's traditions, doctrines and laws, and keeps them through export", async () => {
    const earth = (await call("POST", "/api/worlds", { name: "Earth blocks", template: "earth" })).body.id;
    const view = async (id: string, year: number) =>
      (await call("GET", `/api/worlds/${earth}/entries/${id}/view?t=${t(year)}`)).body.blocks;
    expect(current(await view("kingdom-of-france", 1700), "authority")).toEqual(["auth-absolute"]);
    expect(current(await view("catholicism", 1600), "clergy")).toEqual(["clergy-celibate"]);
    expect((await call("GET", `/api/worlds/${earth}/block-issues`)).body.items).toEqual([]);
    const exported = (await call("GET", `/api/worlds/${earth}/export`)).body;
    const copy = (await call("POST", "/api/worlds/import", { ...exported, name: "Copy" })).body.id;
    const back = (await call("GET", `/api/worlds/${copy}/export`)).body;
    expect(back.data.blocks.picks).toHaveLength(exported.data.blocks.picks.length);
    expect(back.data.blocks.blocks).toHaveLength(exported.data.blocks.blocks.length);
  });

  it("gives an older world the library and the government type field", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 6));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('polity', 'Polity', 'polity');
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1');
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.blocks.slots().length).toBeGreaterThanOrEqual(30);
    expect(w.types().some((x) => x.id === "government")).toBe(true);
    expect(w.fieldsFor("polity").map((f) => f.key)).toContain("government_type");
    w.close();
  });
});
