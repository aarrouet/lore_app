import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-groups-"));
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
const entry = async (id: string, type: string, extra: object = {}) => {
  const res = await call("POST", u("/entries"), {
    id,
    type,
    title: id[0]!.toUpperCase() + id.slice(1),
    time: "0..",
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
};
const post = async (path: string, body: object) => {
  const res = await call("POST", u(path), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const view = async (id: string, year = 100) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body;
const slotOf = (b: any, id: string) =>
  b.groups.flatMap((g: any) => g.slots).find((s: any) => s.slot.id === id);
const current = (b: any, id: string) =>
  (slotOf(b, id)?.picks ?? []).filter((p: any) => p.current).map((p: any) => p.block.id);

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Groups" })).body.id;
  await entry("aeloria", "place");
  await entry("harrow", "place", { kind: "form-settlement", parents: [{ parent: "aeloria" }] });
  await entry("wilds", "place", { parents: [{ parent: "aeloria" }] });
  await entry("norvic", "state");
  await post("/coverages", { layer: "control", place: "harrow", holder: "norvic", strength: "direct" });
  await entry("ada", "person");
  await entry("templars", "group", { kind: "kind-order" });
  await entry("weavers", "group", { kind: "kind-guild" });
  await entry("sun", "religion");
});
afterAll(() => app.close());

describe("kinds and banks", () => {
  it("opens a kind's banks with it, and makes religions Faiths", async () => {
    const b = (await view("templars")).blocks;
    expect(current(b, "group-kind")).toEqual(["kind-order"]);
    expect(slotOf(b, "order-vows")).toBeDefined();
    expect(slotOf(b, "family-type")).toBeUndefined();
    expect(current((await view("sun")).blocks, "group-kind")).toEqual(["kind-faith"]);
    const res = await call("POST", u("/entries/templars/apply-preset"), { preset: "knightly-order" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(current((await view("templars")).blocks, "order-vows")).toContain("ovow-poverty");
    // Old type ids still make the right group.
    await entry("valois", "dynasty");
    expect(current((await view("valois")).blocks, "group-kind")).toEqual(["kind-family"]);
    expect((await call("GET", u("/entries/valois"))).body.type).toBe("group");
  });

  it("nests groups in groups only", async () => {
    await entry("paris-chapter", "group", { kind: "kind-order", parents: [{ parent: "templars" }] });
    const bad = await call("POST", u("/entries"), {
      type: "group",
      title: "Lost chapter",
      time: "0..",
      parents: [{ parent: "harrow" }],
    });
    expect(bad.body.error).toMatch(/not a group/);
  });
});

describe("members and offices", () => {
  it("gives a group members with ranks and offices", async () => {
    await post("/memberships", {
      polity: "templars",
      member: "ada",
      standing: "Grand master",
      time: "50..90",
    });
    const odd = await call("POST", u("/memberships"), {
      polity: "templars",
      member: "harrow",
      standing: "x",
    });
    expect(odd.body.error).toMatch(/can't belong to a group/);
    await post("/offices", { polity: "templars", office: "Treasurer", holder: "ada", time: "40..50" });
    const v = (await view("templars", 60)).polity;
    expect(v.polity).toBeNull();
    expect(v.group.ranks).toContain("Grand master");
    expect(v.group.members[0]).toMatchObject({ kind: "person", label: "People" });
    expect(v.group.members[0].members[0]).toMatchObject({ standing: "Grand master", current: true });
    expect(v.group.offices[0]).toMatchObject({ office: "Treasurer", current: false });
    expect(v.issues).toEqual([]);
    // The person's page lists the group.
    const ada = (await view("ada", 60)).polity;
    expect(ada.standings.map((s: any) => s.polity.id)).toEqual(["templars"]);
  });
});

describe("landholdings", () => {
  it("lets a group hold land inside a polity, each holding with its own tenure and terms", async () => {
    await post("/coverages", {
      layer: "holdings",
      place: "harrow",
      newZone: "Weavers' quarter",
      holder: "weavers",
      strength: "charter",
      terms: ["own-law", "low-justice", "market-right"],
    });
    await post("/coverages", {
      layer: "holdings",
      place: "harrow",
      holder: "weavers",
      strength: "lease",
      share: 5,
      terms: ["pays-rent", "may-sell"],
    });
    const w = (await view("weavers")).territory;
    expect(w.holderLayers).toContain("holdings");
    const charter = w.held.find((c: any) => c.strength === "charter");
    expect(charter.zone.name).toBe("Weavers' quarter");
    expect(charter.terms.map((x: any) => x.name)).toEqual([
      "Its own laws",
      "Low justice",
      "Holds markets and fairs",
    ]);
    // A lease cannot be sold.
    expect(w.issues.map((i: any) => i.code)).toEqual(["term-conflict"]);
    // Land no polity rules cannot be held: it would be the holder's own realm.
    await post("/coverages", { layer: "holdings", place: "wilds", holder: "templars", strength: "free use" });
    const tv = (await view("templars")).territory;
    expect(tv.issues.map((i: any) => i.code)).toEqual(["holding-outside-polity"]);
    const bad = await call("POST", u("/coverages"), {
      layer: "holdings",
      place: "harrow",
      holder: "templars",
      strength: "lease",
      terms: ["fly"],
    });
    expect(bad.body.error).toMatch(/No holding term/);
    // The place shows who holds what inside it.
    const here = (await view("harrow")).territory.here.filter((c: any) => c.layer === "holdings");
    expect(here.map((c: any) => c.holder.id)).toEqual(["weavers", "weavers"]);
  });
});

describe("older worlds", () => {
  it("turns dynasties, cultures and factions into groups of their kind", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-groups-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 10));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('group', 'Group', 'group'), ('polity', 'Polity', 'polity');
      INSERT INTO entry_types (id, name, family, parent) VALUES
        ('dynasty', 'Dynasty', 'group', 'group'), ('culture', 'Culture', 'group', 'group'),
        ('faction', 'Faction', 'group', 'group');
      INSERT INTO field_defs (type, key, label, kind, time_varying, options, sort)
        VALUES ('faction', 'leader', 'Leader', 'entry', 1, NULL, 12);
      INSERT INTO entries (id, type, title, summary, importance, status, created_at, updated_at, start_kind)
        VALUES ('capet', 'dynasty', 'Capet', '', 3, 'canon', 'x', 'x', 'beginning'),
               ('franks', 'culture', 'Franks', '', 3, 'canon', 'x', 'x', 'beginning'),
               ('fronde', 'faction', 'Fronde', '', 3, 'canon', 'x', 'x', 'beginning');
      INSERT INTO meta (key, value) VALUES ('layers-seeded', '1'), ('polity-fields-added', '1');
    `);
    old.close();
    const w = WorldDb.open(file);
    const kind = (id: string) => w.blocks.picks("WHERE entry_id = ? AND slot = 'group-kind'", [id])[0]?.block;
    expect(["capet", "franks", "fronde"].map((id) => [w.getEntry(id).type, kind(id)])).toEqual([
      ["group", "kind-family"],
      ["group", "kind-culture"],
      ["group", "kind-faction"],
    ]);
    expect(w.types().some((x) => ["dynasty", "culture", "faction"].includes(x.id))).toBe(false);
    // Culture banks open on Culture groups; a faction's fields on Factions.
    expect(w.blocks.slots().find((s) => s.id === "ethos")).toMatchObject({
      appliesTo: ["group"],
      when: ["kind-culture"],
    });
    expect(w.fieldsFor("group").find((f) => f.key === "leader")?.when).toEqual(["kind-faction"]);
    expect(w.entryIsA("franks", "culture")).toBe(true);
    expect(w.entryIsA("capet", "culture")).toBe(false);
    expect(w.territory.layers().some((l) => l.id === "holdings")).toBe(true);
    w.close();
  });
});
