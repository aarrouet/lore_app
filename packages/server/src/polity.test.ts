import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-polity-"));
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
const view = async (id: string, year: number) =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}`))).body.polity;

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Aeloria" })).body.id;
  await entry("aeloria", "world", "0..");
  await entry("vale", "region", "0..", { parents: [{ parent: "aeloria" }] });
  await entry("norvic", "state", "100..500");
  await entry("elden", "state", "100..");
  await entry("aria", "person", "120..180");
  await entry("bren", "person", "150..230");
  await entry("norvish", "culture", "0..");
  await entry("sun", "religion", "0..");
  await post("/coverages", { layer: "control", place: "vale", holder: "norvic", strength: "direct" });
  await post("/coverages", { layer: "culture", place: "vale", holder: "norvish", strength: "dominant" });
});
afterAll(() => app.close());

describe("reigns and offices", () => {
  it("shows the ruler of the year, with title and how they came to power", async () => {
    await post("/reigns", {
      polity: "norvic",
      rulers: ["aria"],
      title: "Queen",
      how: "inheritance",
      time: "140..170",
    });
    await post("/reigns", {
      polity: "norvic",
      rulers: ["bren"],
      title: "King",
      how: "usurpation",
      time: "170..200",
    });
    const v150 = await view("norvic", 150);
    expect(v150.polity.reign).toMatchObject({ title: "Queen", how: "inheritance", rulers: [{ id: "aria" }] });
    expect((await view("norvic", 175)).polity.reign.rulers.map((r: any) => r.id)).toEqual(["bren"]);
    expect((await view("norvic", 210)).polity.reign).toBeNull();
    expect(v150.polity.reigns).toHaveLength(2);
    // On the ruler's page, the reign shows the other way round.
    expect((await view("aria", 150)).ruled.map((r: any) => [r.polity.id, r.title, r.current])).toEqual([
      ["norvic", "Queen", true],
    ]);
  });

  it("keeps co-rulers in one reign, and warns when two reigns overlap", async () => {
    const id = await post("/reigns", { polity: "elden", rulers: ["aria", "bren"], time: "160..175" });
    expect((await view("elden", 165)).polity.reign.rulers.map((r: any) => r.id)).toEqual(["aria", "bren"]);
    const clash = await post("/reigns", { polity: "elden", rulers: ["bren"], time: "170..200" });
    expect((await view("elden", 165)).issues.map((i: any) => i.code)).toContain("reign-overlap");
    await call("DELETE", u(`/reigns/${clash}`));
    expect((await view("elden", 165)).issues).toEqual([]);
    await call("DELETE", u(`/reigns/${id}`));
  });

  it("lists offices and their holders", async () => {
    await post("/offices", { polity: "norvic", office: "Chancellor", holder: "bren", time: "160..170" });
    expect(
      (await view("norvic", 165)).polity.offices.map((o: any) => [o.office, o.holder.id, o.current]),
    ).toEqual([["Chancellor", "bren", true]]);
    expect((await view("bren", 165)).officesHeld.map((o: any) => o.polity.id)).toEqual(["norvic"]);
  });

  it("refuses rulers for what is not a polity", async () => {
    const res = await call("POST", u("/reigns"), { polity: "vale", rulers: ["aria"] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not a polity/);
  });
});

describe("members", () => {
  it("groups members by kind with their standing, and where a culture lives", async () => {
    await post("/memberships", { polity: "norvic", member: "norvish", standing: "primary" });
    await post("/memberships", { polity: "norvic", member: "sun", standing: "tolerated", time: "100..300" });
    await post("/memberships", { polity: "norvic", member: "sun", standing: "state faith", time: "300.." });
    const v = await view("norvic", 350);
    const groups = Object.fromEntries(v.polity.members.map((g: any) => [g.kind, g]));
    expect(groups.culture.members[0]).toMatchObject({ standing: "primary", current: true });
    expect(groups.culture.members[0].presence).toEqual([
      { place: { id: "vale", name: "Vale", type: "region" }, strength: "dominant", share: null },
    ]);
    expect(groups.faith.suggestions).toContain("state faith");
    expect(groups.faith.members.filter((m: any) => m.current).map((m: any) => m.standing)).toEqual([
      "state faith",
    ]);
    // The Sun Church has a standing but covers none of Norvic's places: a warning, not a refusal.
    expect(v.issues.map((i: any) => i.code)).toContain("not-on-territory");
    await post("/coverages", { layer: "religion", place: "vale", holder: "sun", strength: "state" });
    expect((await view("norvic", 350)).issues.map((i: any) => i.code)).not.toContain("not-on-territory");
    // The faith's page lists its standings in polities.
    expect((await view("sun", 350)).standings.map((m: any) => [m.polity.id, m.standing, m.current])).toEqual([
      ["norvic", "tolerated", false],
      ["norvic", "state faith", true],
    ]);
  });
});

describe("subject links", () => {
  it("puts one polity under another and counts the subject's land for the overlord", async () => {
    const id = await post("/subject-links", {
      subject: "norvic",
      overlord: "elden",
      kind: "vassal",
      obligation: "high",
      terms: "Troops every spring.",
      time: "200..400",
    });
    const elden = await view("elden", 250);
    expect(elden.polity.subjects.map((s: any) => [s.subject.id, s.kind, s.obligation, s.current])).toEqual([
      ["norvic", "vassal", "high", true],
    ]);
    expect(elden.polity.throughSubjects).toEqual([
      {
        place: { id: "vale", name: "Vale", type: "region" },
        via: { id: "norvic", name: "Norvic", type: "state" },
      },
    ]);
    expect((await view("elden", 450)).polity.throughSubjects).toEqual([]);
    expect((await view("norvic", 250)).polity.overlords.map((s: any) => s.overlord.id)).toEqual(["elden"]);

    // A loop of overlords is flagged.
    const back = await post("/subject-links", {
      subject: "elden",
      overlord: "norvic",
      kind: "tributary",
      time: "300..350",
    });
    expect((await view("norvic", 320)).issues.map((i: any) => i.code)).toContain("subject-cycle");
    await call("DELETE", u(`/subject-links/${back}`));
    await call("PUT", u(`/subject-links/${id}`), {
      subject: "norvic",
      overlord: "elden",
      kind: "tributary",
      time: "200..400",
    });
    expect((await view("elden", 250)).polity.subjects[0].kind).toBe("tributary");
    expect(
      (await call("POST", u("/subject-links"), { subject: "elden", overlord: "elden", kind: "vassal" }))
        .status,
    ).toBe(400);
  });

  it("lists land a polity has lost", async () => {
    await post("/coverages", {
      layer: "control",
      place: "vale",
      holder: "elden",
      strength: "direct",
      time: "100..150",
    });
    expect((await view("elden", 300)).polity.lost.map((l: any) => l.place.id)).toEqual(["vale"]);
  });
});

describe("Earth", () => {
  it("shows France with its rulers, faiths, estates, offices and factions", async () => {
    const earth = (await call("POST", "/api/worlds", { name: "Earth polities", template: "earth" })).body.id;
    const v = async (id: string, year: number) =>
      (await call("GET", `/api/worlds/${earth}/entries/${id}/view?t=${t(year)}`)).body.polity;
    const france = await v("kingdom-of-france", 1630);
    expect(france.polity.reign).toMatchObject({ title: "King", rulers: [{ id: "louis-xiii" }] });
    const faiths = france.polity.members
      .find((g: any) => g.kind === "faith")
      .members.filter((m: any) => m.current);
    expect(faiths.map((m: any) => [m.member.id, m.standing])).toEqual([
      ["catholicism", "state faith"],
      ["protestantism", "tolerated"],
    ]);
    expect(france.polity.offices.filter((o: any) => o.current).map((o: any) => o.holder.id)).toEqual([
      "richelieu",
    ]);
    expect(france.polity.factions.map((f: any) => f.id).sort()).toEqual(["catholic-league", "the-fronde"]);
    expect(france.issues).toEqual([]);
    const spain = await v("spain", 1600);
    expect(spain.polity.throughSubjects.map((x: any) => x.place.id).sort()).toEqual(
      expect.arrayContaining(["milan", "naples", "portugal"]),
    );
    // A world with no problems at all.
    expect((await call("GET", `/api/worlds/${earth}/polity-issues`)).body.items).toEqual([]);
    // Export and import keep everything.
    const exported = (await call("GET", `/api/worlds/${earth}/export`)).body;
    expect(exported.data.polity.reigns.length).toBeGreaterThanOrEqual(50);
    const copy = (await call("POST", "/api/worlds/import", { ...exported, name: "Copy" })).body.id;
    const back = (await call("GET", `/api/worlds/${copy}/export`)).body;
    expect(back.data.polity.subjects).toHaveLength(exported.data.polity.subjects.length);
    expect(back.data.polity.memberships).toHaveLength(exported.data.polity.memberships.length);
  });
});

describe("upgrading older world files", () => {
  it("turns ruler-of relations into reigns and gives polities their new fields", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 4));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('place', 'Place', 'place'), ('person', 'Person', 'person');
      INSERT INTO entry_types (id, name, family, parent) VALUES ('state', 'State', 'place', 'place');
      INSERT INTO relation_kinds (id, forward, reverse, category, symmetric) VALUES
        ('ruler_of', 'ruler of', 'ruled by', 'political', 0);
      INSERT INTO entries (id, type, title, time_start, created_at, updated_at) VALUES
        ('norvic', 'state', 'Norvic', 100, '', ''), ('aria', 'person', 'Aria', 120, '', '');
      INSERT INTO relations (id, kind, from_id, to_id, role, valid_start, valid_end) VALUES
        ('r1', 'ruler_of', 'aria', 'norvic', 'Queen', 140, 170);
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.polity.reigns().map((r) => [r.polity, r.rulers, r.title, r.valid])).toEqual([
      ["norvic", ["aria"], "Queen", { start: 140, end: 170 }],
    ]);
    expect(w.db.prepare("SELECT count(*) AS n FROM relations").get()).toEqual({ n: 0 });
    expect(w.fieldsFor("state").map((f) => f.key)).toEqual(
      expect.arrayContaining(["seat", "ruling_class", "motto"]),
    );
    w.close();
  });
});
