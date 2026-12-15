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
    expect(groups).toEqual([
      "Nature and callings",
      "Standing",
      "Mind",
      "Body",
      "Skill",
      "Supernatural",
      "Renown",
    ]);
    const vale = (await call("GET", u(`/entries/vale/view?t=${t(1)}`))).body.blocks;
    expect(vale.groups[0].group).toBe("Form and functions");
    expect(slot(vale, "ethos")).toBeUndefined();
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
      ["group-kind", true],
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

  it("lets Earth's faiths inherit from their religion, list their branches and compare with what they inherit", async () => {
    const earth = (await call("POST", "/api/worlds", { name: "Earth faiths", template: "earth" })).body.id;
    const get = async (path: string) => (await call("GET", `/api/worlds/${earth}${path}`)).body;
    const calvinism = await get(`/entries/calvinism/view?t=${t(1600)}`);
    expect(calvinism.isFaith).toBe(true);
    const virtue = slot(calvinism.blocks, "virtue");
    expect(virtue.picks).toEqual([]);
    expect(virtue.inherited.from.id).toBe("christianity");
    expect(virtue.inherited.blocks.map((b: any) => b.id).sort()).toEqual(["chaste", "generous", "humble"]);
    // Its own picks win over what it would inherit.
    expect(slot(calvinism.blocks, "faith-organisation").inherited).toBeNull();
    const christianity = await get(`/entries/christianity/view?t=${t(1600)}`);
    expect(christianity.children.map((c: any) => c.id)).toEqual(
      expect.arrayContaining(["catholicism", "eastern-orthodoxy", "protestantism"]),
    );
    const cmp = await get(`/compare?a=calvinism&b=catholicism&t=${t(1600)}`);
    expect(cmp.rows.find((r: any) => r.slot.id === "virtue").same).toBe(true);
    expect(cmp.rows.find((r: any) => r.slot.id === "clergy").same).toBe(false);
  });

  it("records a faith blending two others that carry on", async () => {
    await entry("moon", "faith", "0..", { parents: [{ parent: "sun" }] });
    await entry("star", "faith", "0..");
    await entry("dusk", "faith", "300..");
    await post("/transitions", {
      kind: "syncretism",
      date: "300",
      before: [{ entry: "moon" }, { entry: "star" }],
      after: [{ entry: "dusk" }],
    });
    const view = async (id: string) => (await call("GET", u(`/entries/${id}/view?t=${t(400)}`))).body;
    expect((await view("dusk")).origin.kind).toBe("syncretism");
    expect((await view("dusk")).lineage.predecessors.map((p: any) => p.id).sort()).toEqual(["moon", "star"]);
    const moon = await view("moon");
    expect(moon.existsAtT).toBe(true);
    expect(moon.changes.map((c: any) => [c.kind, c.role])).toEqual([["syncretism", "lost"]]);
    // A faith inside a religion inherits from it; the religion lists it as a branch.
    expect((await view("sun")).children.map((c: any) => c.id)).toEqual(["moon"]);
  });

  it("brings an older world the faith types, fields, holy sites and governance slots, and keeps its transitions", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 7));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('group', 'Group', 'group'), ('religion', 'Religion', 'group');
      UPDATE entry_types SET parent = 'group' WHERE id = 'religion';
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1');
      INSERT INTO entries (id, type, title, time_start, created_at, updated_at) VALUES
        ('a', 'religion', 'A', 0, '', ''), ('b', 'religion', 'B', 100, '', '');
      INSERT INTO transitions (id, kind, valid_start) VALUES ('t1', 'breakaway', 100);
      INSERT INTO transition_sides (transition_id, side, entry_id, sort) VALUES ('t1', 'before', 'a', 0), ('t1', 'after', 'b', 0);
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.types().map((x) => x.id)).toEqual(expect.arrayContaining(["faith", "religion-family"]));
    expect(w.fieldsFor("religion").map((f) => f.key)).toEqual(
      expect.arrayContaining(["adherents", "head_title", "scriptures"]),
    );
    expect(w.relationKinds().map((k) => k.id)).toContain("holy_site_of");
    expect(w.blocks.slots().find((x) => x.id === "head-of-faith")?.group).toBe("Governance");
    expect(w.blocks.blocks().map((b) => b.id)).toEqual(
      expect.arrayContaining(["org-episcopal", "tenet-sacraments"]),
    );
    expect(w.transitions("b").map((x) => x.kind)).toEqual(["breakaway"]);
    w.close();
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
