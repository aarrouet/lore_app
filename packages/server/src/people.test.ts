import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";
import { WORLD_MIGRATIONS, migrate } from "./db/schema.js";
import { WorldDb } from "./db/world-db.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-people-"));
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
const person = async (id: string, time: string, gender?: string, extra: object = {}) => {
  const res = await call("POST", u("/entries"), {
    id,
    type: "character",
    title: id[0]!.toUpperCase() + id.slice(1),
    time,
    ...(gender ? { fields: [{ field: "gender", value: gender }] } : {}),
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
};
const view = async (id: string, year: number, q = "") =>
  (await call("GET", u(`/entries/${id}/view?t=${t(year)}${q}`))).body.person;
const parent = async (child: string, parent: string, extra: object = {}) => {
  const res = await call("POST", u("/parentages"), { child, parent, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Aeloria" })).body.id;
  await person("gil", "1100..1170", "Male");
  await person("hana", "1105..1180", "Female");
  await person("tomas", "1130..1210", "Male");
  await person("ilsa", "1133..1220", "Female");
  await person("mira", "1160..1240", "Female");
  await person("aldric", "1180..1250", "Male");
  await person("bren", "1183..1260", "Male");
  await person("cara", "1170..", "Female");
  for (const c of ["tomas", "ilsa"]) for (const p of ["gil", "hana"]) await parent(c, p);
  for (const c of ["aldric", "bren"]) for (const p of ["tomas", "mira"]) await parent(c, p);
  await parent("cara", "ilsa");
});
afterAll(() => app.close());

describe("family", () => {
  it("shows parents with gendered words on one side and children on the other", async () => {
    const a = await view("aldric", 1200);
    expect(a.parents.map((p: any) => [p.parent.id, p.word])).toEqual([
      ["tomas", "father"],
      ["mira", "mother"],
    ]);
    const tomas = await view("tomas", 1200);
    expect(tomas.children).toHaveLength(1);
    expect(tomas.children[0].otherParent.id).toBe("mira");
    expect(tomas.children[0].children.map((c: any) => [c.child.id, c.word])).toEqual([
      ["aldric", "son"],
      ["bren", "son"],
    ]);
  });

  it("derives siblings, grandparents, aunts and cousins, with the people in between", async () => {
    const a = await view("aldric", 1200);
    expect(a.siblings.map((s: any) => [s.other.id, s.word])).toEqual([["bren", "brother"]]);
    const word = (id: string) => a.kin.find((k: any) => k.other.id === id)?.word;
    expect(word("gil")).toBe("grandfather");
    expect(word("ilsa")).toBe("aunt");
    expect(word("cara")).toBe("first cousin");
    expect(a.kin.find((k: any) => k.other.id === "cara").via.map((v: any) => v.id)).toEqual([
      "tomas",
      "gil",
      "ilsa",
    ]);
    expect(a.birthOrder).toBe("eldest son of 2 children");
    expect(a.age).toBe(20);
  });

  it("supports bastards, adoptions with separation, and hides relatives on request", async () => {
    await person("dax", "1190..", "Male");
    await parent("dax", "tomas", {
      legitimacy: [{ value: "illegitimate" }, { from: "1205", value: "legitimized" }],
    });
    await person("pell", "1150..1230", "Male");
    const mother = await parent("dax", "mira");
    await call("PUT", u(`/parentages/${mother}`), {
      child: "dax",
      parent: "mira",
      separation: { kind: "given up", date: "1191" },
    });
    await parent("dax", "pell", { kind: "adoptive", time: "1191.." });
    const d = await view("dax", 1200);
    const byId = (id: string) => d.parents.find((p: any) => p.parent.id === id);
    expect(byId("tomas").legitimacy).toBe("illegitimate");
    expect((await view("dax", 1210)).parents.find((p: any) => p.parent.id === "tomas").legitimacy).toBe(
      "legitimized",
    );
    expect(byId("mira").separation).toMatchObject({ kind: "given up", date: "1191" });
    expect(byId("pell").word).toBe("adoptive father");
    const tomas = await view("tomas", 1200);
    const dax = tomas.children.flatMap((g: any) => g.children).find((c: any) => c.child.id === "dax");
    expect(dax.illegitimate).toBe(true);

    expect((await view("aldric", 1200)).siblings.find((s: any) => s.other.id === "dax").word).toBe("brother");
    await call("PUT", u("/people/aldric/hidden/dax"), { hidden: true });
    expect((await view("aldric", 1200)).siblings.some((s: any) => s.other.id === "dax")).toBe(false);
    expect((await view("aldric", 1200)).hidden.map((h: any) => h.id)).toEqual(["dax"]);
    await call("PUT", u("/people/aldric/hidden/dax"), { hidden: false });
  });

  it("keeps secret parents out of what the world believes", async () => {
    await person("fen", "1195..", "Male");
    await parent("fen", "cara");
    await parent("fen", "aldric", { knowledge: "secret" });
    await parent("fen", "bren", { knowledge: "believed" });
    const truth = await view("fen", 1200);
    expect(truth.parents.filter((p: any) => p.counted).map((p: any) => p.parent.id)).toEqual([
      "cara",
      "aldric",
    ]);
    const pub = await view("fen", 1200, "&family=public");
    expect(pub.parents.filter((p: any) => p.counted).map((p: any) => p.parent.id)).toEqual(["cara", "bren"]);
  });

  it("gives siblings with unknown parents a shared unnamed parent", async () => {
    await person("orla", "1150..", "Female");
    await person("pim", "1152..", "Male");
    expect((await call("POST", u("/people/orla/siblings"), { other: "pim" })).status).toBe(201);
    const o = await view("orla", 1160);
    expect(o.siblings.map((s: any) => [s.other.id, s.word])).toEqual([["pim", "half-brother"]]);
    expect(o.parents[0].parent.type).toBe("unnamed");
  });

  it("warns about unlikely parents and dismisses warnings", async () => {
    await person("old", "1300..", "Female");
    const id = await parent("aldric", "old");
    const a = await view("aldric", 1200);
    expect(a.warnings.map((w: any) => w.key)).toEqual(["bio-parents:aldric", `parent-younger:${id}`]);
    await call("PUT", u("/entries/aldric/dismissed"), { key: `parent-younger:${id}` });
    expect((await view("aldric", 1200)).warnings.map((w: any) => w.key)).toEqual(["bio-parents:aldric"]);
    expect((await view("aldric", 1200)).dismissedCount).toBe(1);
    await call("DELETE", u(`/parentages/${id}`));
  });
});

describe("partners", () => {
  it("numbers partners, ends them with a death and marks the survivor widowed", async () => {
    await person("pol", "1150..1250", "Male");
    const first = await call("POST", u("/partnerships"), {
      a: "tomas",
      b: "mira",
      forms: [{ value: "betrothed" }, { from: "1175", value: "married" }],
    });
    expect(first.status).toBe(201);
    await call("POST", u("/partnerships"), {
      a: "mira",
      b: "pol",
      forms: [{ value: "married" }],
      time: "1212..",
    });
    const m1170 = await view("mira", 1170);
    expect(m1170.partners[0].word).toBe("fiancé");
    const m1211 = await view("mira", 1211);
    expect(m1211.partners.map((p: any) => [p.other.id, p.word, p.state])).toEqual([
      ["tomas", "late husband", "former"],
      ["pol", "husband", "future"],
    ]);
    expect(m1211.status).toEqual(["widow"]);
    expect((await view("mira", 1213)).status).toEqual([]);
    // Pol becomes the boys' stepfather while he is married to their mother.
    const a = await view("aldric", 1220);
    expect(a.steps.map((s: any) => [s.other.id, s.word])).toEqual([["pol", "stepfather"]]);
    expect(a.inLaws).toEqual([]);
    expect((await view("pol", 1220)).steps.map((s: any) => s.word)).toEqual([
      "stepson",
      "stepson",
      "stepson",
    ]);
  });

  it("labels a partnership recognised by one side only as claimed", async () => {
    await person("vex", "1180..", "Female");
    await call("POST", u("/partnerships"), {
      a: "vex",
      b: "bren",
      forms: [{ value: "married" }],
      recognisedBy: "a",
    });
    const b = await view("bren", 1210);
    expect(b.partners[0].word).toBe("claimed wife");
    expect(b.partners[0].claimedBy.id).toBe("vex");
    // In-laws follow partners.
    expect((await view("vex", 1210)).inLaws.map((x: any) => x.word)).toContain("mother-in-law");
  });
});

describe("bonds", () => {
  it("stores attitude, sentiments, the informal line and living together, each over time", async () => {
    const res = await call("PUT", u("/bonds"), {
      a: "aldric",
      b: "cara",
      phases: [
        { layer: "informal", dir: "both", from: "1190", labels: ["friend"] },
        { layer: "informal", dir: "both", from: "1200", labels: ["lover", "rival"] },
        { layer: "informal", dir: "both", from: "1210", labels: ["enemy"], holder: "b" },
        { layer: "attitude", dir: "ab", attitude: 0 },
        { layer: "attitude", dir: "ab", from: "1200", attitude: 2 },
        { layer: "attitude", dir: "ba", from: "1210", attitude: -2 },
        { layer: "sentiment", dir: "ab", from: "1200", labels: ["in love with", "admires"] },
      ],
      cohabitations: [{ time: "1201..1209" }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const a = await view("aldric", 1205);
    const bond = a.bonds.find((b: any) => b.other.id === "cara");
    expect(bond.informal.labels).toEqual(["lover", "rival"]);
    expect(bond.attitude).toEqual({ mine: "extremely positive", theirs: null });
    expect(bond.sentiments.mine).toEqual(["in love with", "admires"]);
    expect(bond.cohabiting).toBe(true);
    expect(bond.kinship).toBe("first cousin");
    // Seen from Cara, directions turn around.
    const c = (await view("cara", 1215)).bonds.find((b: any) => b.other.id === "aldric");
    expect(c.attitude).toEqual({ mine: "extremely negative", theirs: "extremely positive" });
    expect(c.informal).toEqual({ labels: ["enemy"], oneSided: "only Cara" });
    expect(c.former).toEqual(["former friend", "former lover", "former rival"]);
    expect(c.timeline.map((m: any) => m.date)).toContain("1201");
    // Saving from Cara's side keeps one bond, with the directions put back.
    await call("PUT", u("/bonds"), { ...c.edit, note: "Cousins and lovers." });
    const again = (await view("aldric", 1205)).bonds.filter((b: any) => b.other.id === "cara");
    expect(again).toHaveLength(1);
    expect(again[0].attitude.mine).toBe("extremely positive");
    expect(again[0].note).toBe("Cousins and lovers.");
  });

  it("refuses directions that make no sense", async () => {
    const bad = await call("PUT", u("/bonds"), {
      a: "aldric",
      b: "bren",
      phases: [{ layer: "attitude", dir: "both", attitude: 1 }],
    });
    expect(bad.status).toBe(400);
  });

  it("adds custom sentiment labels to the world", async () => {
    const res = await call("PUT", u("/sentiments"), { labels: ["Owes a Blood Debt to", "admires"] });
    expect(res.body.custom).toEqual(["owes a blood debt to"]);
    expect((await call("GET", `/api/worlds/${W}`)).body.sentimentLabels).toEqual(["owes a blood debt to"]);
  });
});

describe("roles", () => {
  it("shows each side its own word", async () => {
    const res = await call("POST", u("/roles"), {
      kind: "doctor",
      holder: "ilsa",
      other: "aldric",
      time: "1195..1205",
    });
    expect(res.status).toBe(201);
    expect((await view("ilsa", 1200)).roles.map((r: any) => [r.label, r.other.id, r.current])).toEqual([
      ["doctor of", "aldric", true],
    ]);
    expect((await view("aldric", 1210)).roles.map((r: any) => [r.label, r.current])).toEqual([
      ["patient of", false],
    ]);
    expect(
      (await call("POST", u("/roles"), { kind: "wizard", holder: "ilsa", other: "aldric" })).status,
    ).toBe(400);
  });
});

describe("start and end kinds", () => {
  it("lets any person exist since the beginning, with a warning", async () => {
    await person("eon", "", "Neutral", { startKind: "beginning" });
    const v = (await call("GET", u(`/entries/eon/view?t=${t(-5000)}`))).body;
    expect(v.existsAtT).toBe(true);
    expect(v.entry.time).toBe("since the beginning");
    expect(v.person.warnings[0].key).toBe("since-beginning:eon");
  });

  it("tells an unknown death from a living person, and an end no later than a date", async () => {
    await person("lost", "1100..", "Male", { endKind: "unknown" });
    expect((await call("GET", u(`/entries/lost/view?t=${t(1150)}`))).body.entry.time).toBe("1100 – ?");
    await call("PATCH", u("/entries/lost"), { time: "1100..1250", endKind: "before" });
    const v = (await call("GET", u(`/entries/lost/view?t=${t(1150)}`))).body;
    expect(v.entry.time).toBe("1100 – before 1250");
    const bad = await call("PATCH", u("/entries/lost"), { time: "1100..", endKind: "before" });
    expect(bad.status).toBe(400);
    expect((await call("GET", u("/entries/lost"))).body.endKind).toBe("before");
  });
});

describe("new relatives from a page", () => {
  it("previews what can be copied and what would not fit, then creates the relative", async () => {
    const { body: kingdom } = await call("POST", u("/entries"), {
      type: "state",
      title: "Kingdom of Vel",
      time: "1150..1300",
    });
    await call("POST", u("/relations"), { kind: "member_of", from: "aldric", to: kingdom.id });
    const preview = await call("POST", u("/people/aldric/relatives/preview"), { birth: "c.1100" });
    expect(preview.body).toEqual([
      {
        key: expect.stringMatching(/^rel:/),
        label: "member of Kingdom of Vel",
        issue: "partial",
        targetTime: "1150..1300",
      },
    ]);
    const key = preview.body[0].key;
    const created = await call("POST", u("/people/aldric/relatives"), {
      relation: "child",
      title: "Gwen",
      gender: "Female",
      birth: "1215",
      copy: [{ key, mode: "clip" }],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const g = (await call("GET", u(`/entries/${created.body.id}/view?t=${t(1230)}`))).body;
    expect(g.person.parents.map((p: any) => [p.parent.id, p.word])).toEqual([["aldric", "father"]]);
    expect(g.entry.time).toBe("1215 – ?");
    expect(g.relations.map((r: any) => r.other.id)).toEqual([kingdom.id]);

    const sib = await call("POST", u("/people/bren/relatives"), {
      relation: "sibling",
      title: "Nell",
      gender: "Female",
      birth: "1186",
    });
    const nell = (await call("GET", u(`/entries/${sib.body.id}/view?t=${t(1200)}`))).body.person;
    expect(nell.siblings.map((s: any) => [s.other.id, s.word])).toEqual(
      expect.arrayContaining([
        ["aldric", "brother"],
        ["bren", "brother"],
      ]),
    );
  });
});

describe("living together suggested from homes", () => {
  it("suggests, accepts and rejects", async () => {
    const make = async (id: string, type: string, parentPlace?: string) => {
      await call("POST", u("/entries"), {
        id,
        type,
        title: id,
        time: "1000..",
        ...(parentPlace ? { parents: [{ parent: parentPlace }] } : {}),
      });
    };
    await make("main-street", "street");
    await make("house-1", "building", "main-street");
    await make("house-2", "building", "main-street");
    await call("POST", u("/relations"), {
      kind: "lives_in",
      from: "aldric",
      to: "house-1",
      time: "1200..1210",
    });
    await call("POST", u("/relations"), {
      kind: "lives_in",
      from: "bren",
      to: "house-1",
      time: "1205..1215",
    });
    await call("POST", u("/relations"), {
      kind: "lives_in",
      from: "ilsa",
      to: "house-2",
      time: "1190..1220",
    });
    const a = await view("aldric", 1206);
    expect(a.suggestions.map((s: any) => [s.kind, s.other.id])).toEqual([
      ["cohabitation", "bren"],
      ["neighbour", "ilsa"],
    ]);
    await call("PUT", u("/people/aldric/suggestions"), {
      other: "bren",
      kind: "cohabitation",
      choice: "accepted",
      place: "house-1",
      time: "1205..1210",
    });
    await call("PUT", u("/people/aldric/suggestions"), {
      other: "ilsa",
      kind: "neighbour",
      choice: "accepted",
    });
    const after = await view("aldric", 1206);
    expect(after.suggestions).toEqual([]);
    expect(after.neighbours.map((n: any) => n.id)).toEqual(["ilsa"]);
    expect(after.bonds.find((b: any) => b.other.id === "bren").cohabiting).toBe(true);
  });
});

describe("export and import", () => {
  it("keeps every people record", async () => {
    const exported = (await call("GET", `/api/worlds/${W}/export`)).body;
    expect(exported.data.people.parentages.length).toBeGreaterThan(10);
    const copy = await call("POST", "/api/worlds/import", { ...exported, name: "Copy" });
    expect(copy.status).toBe(201);
    const again = (await call("GET", `/api/worlds/${copy.body.id}/export`)).body;
    expect(again.data.people).toEqual(exported.data.people);
  });
});

describe("upgrading older world files", () => {
  it("turns family and friendships between people into the people model", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lore-old-")), "old.sqlite");
    const old = new Database(file);
    migrate(old, WORLD_MIGRATIONS.slice(0, 3));
    old.exec(`
      INSERT INTO entry_types (id, name, family) VALUES ('person', 'Person', 'person'), ('place', 'Place', 'place');
      INSERT INTO relation_kinds (id, forward, reverse, category, symmetric) VALUES
        ('parent_of', 'parent of', 'child of', 'family', 0), ('friend_of', 'friend of', 'friend of', 'social', 1),
        ('lives_in', 'lives in', 'home of', 'location', 0);
      INSERT INTO entries (id, type, title, time_start, created_at, updated_at) VALUES
        ('a', 'person', 'A', 0, '', ''), ('b', 'person', 'B', 10, '', ''), ('home', 'place', 'Home', 0, '', '');
      INSERT INTO relations (id, kind, from_id, to_id) VALUES
        ('r1', 'parent_of', 'a', 'b'), ('r2', 'friend_of', 'a', 'b'), ('r3', 'lives_in', 'a', 'home');
    `);
    old.close();
    const w = WorldDb.open(file);
    expect(w.db.prepare("SELECT id FROM relations").all()).toEqual([{ id: "r3" }]);
    const people = w.people.data();
    expect(people.parentages.map((p) => [p.child, p.parent])).toEqual([["b", "a"]]);
    expect(people.bonds[0]?.phases[0]?.labels).toEqual(["friend"]);
    expect(w.getEntry("a").endKind).toBeUndefined();
    expect(w.db.prepare("SELECT end_kind FROM entries WHERE id = 'a'").get()).toEqual({ end_kind: "still" });
    w.close();
  });
});
