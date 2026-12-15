import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, bodyFromMarkup, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";

const worldsDir = mkdtempSync(join(tmpdir(), "lore-api-"));
const app = buildApp({ worldsDir });
const standard = compileCalendar(GREGORIAN_STANDARD);
const t = (year: number) => fromCalendarDate({ year }, standard);

async function call<T = any>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  url: string,
  payload?: unknown,
) {
  const res = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
  return { status: res.statusCode, body: (res.body ? res.json() : undefined) as T, headers: res.headers };
}

let earthId: string;
beforeAll(async () => {
  earthId = (await call("POST", "/api/worlds", { name: "Earth", template: "earth" })).body.id;
});
afterAll(() => app.close());

describe("health", () => {
  it("answers", async () => {
    expect((await call("GET", "/api/health")).body).toMatchObject({ status: "ok" });
  });
});

describe("worlds", () => {
  it("creates a blank world with the default calendar, types and fields", async () => {
    const created = await call("POST", "/api/worlds", { name: "  Aeloria  " });
    expect(created.status).toBe(201);
    expect(created.body.name).toBe("Aeloria");
    const meta = await call("GET", `/api/worlds/${created.body.id}`);
    expect(meta.body.calendars.map((c: { id: string }) => c.id)).toEqual(["standard"]);
    expect(meta.body.types.length).toBeGreaterThan(30);
    expect(meta.body.fields.some((f: { key: string }) => f.key === "capital")).toBe(true);
    expect(meta.body.counts).toEqual({});
  });

  it("lists, renames, duplicates and deletes worlds", async () => {
    const { body: w } = await call("POST", "/api/worlds", { name: "Draft world" });
    expect((await call("PATCH", `/api/worlds/${w.id}`, { name: "Renamed" })).body.name).toBe("Renamed");
    const copy = await call("POST", `/api/worlds/${w.id}/duplicate`, {});
    expect(copy.body.name).toBe("Renamed (copy)");
    const names = (await call("GET", "/api/worlds")).body.map((x: { name: string }) => x.name);
    expect(names).toEqual(expect.arrayContaining(["Renamed", "Renamed (copy)", "Earth"]));
    expect((await call("DELETE", `/api/worlds/${w.id}`)).status).toBe(204);
    expect((await call("GET", `/api/worlds/${w.id}`)).status).toBe(404);
    expect(existsSync(join(worldsDir, ".trash"))).toBe(true);
    expect(readdirSync(join(worldsDir, ".trash")).some((f) => f.startsWith(w.id))).toBe(true);
  });

  it("exports a world and imports it back as a new one", async () => {
    const exported = await call("GET", `/api/worlds/${earthId}/export`);
    expect(exported.headers["content-disposition"]).toContain("Earth.lore.json");
    expect(exported.body.format).toBe("lore-world");
    const imported = await call("POST", "/api/worlds/import", { ...exported.body, name: "Earth again" });
    expect(imported.status).toBe(201);
    const a = (await call("GET", `/api/worlds/${earthId}`)).body.counts;
    const b = (await call("GET", `/api/worlds/${imported.body.id}`)).body.counts;
    expect(b).toEqual(a);
  });

  it("refuses bad requests with a readable message", async () => {
    expect((await call("POST", "/api/worlds", { name: "" })).status).toBe(400);
    expect(
      (await call("POST", "/api/worlds", { name: "X", template: "earth", level: "atlantis" })).body.error,
    ).toMatch(/Unknown level/);
    expect((await call("POST", "/api/worlds/import", { format: "zip" })).status).toBe(400);
    expect((await call("GET", "/api/worlds/nope")).status).toBe(404);
  });
});

describe("entries", () => {
  const url = (path = "") => `/api/worlds/${earthId}${path}`;

  it("lists entries by type, including sub-types", async () => {
    const places = await call("GET", url("/entries?type=place&limit=500"));
    expect(places.body.total).toBeGreaterThan(80);
    // An old type id still works: "city" lists the places of the Settlement form.
    const cities = await call("GET", url("/entries?type=city&limit=500"));
    const ids = cities.body.items.map((e: { id: string }) => e.id);
    expect(ids).toContain("paris");
    expect(ids).not.toContain("france");
    expect(cities.body.items.every((e: { type: string }) => e.type === "place")).toBe(true);
    const settlements = await call("GET", url("/entries?type=place&block=form-settlement&limit=500"));
    expect(settlements.body.total).toBe(cities.body.total);
    expect((await call("GET", url("/entries?tag=explorer"))).body.total).toBe(3);
  });

  it("shows the Roman Empire page with the ruler of the chosen year", async () => {
    const view = async (year: number) =>
      (await call("GET", url(`/entries/roman-empire/view?t=${t(year)}`))).body;
    const rulers = (v: any) => v.polity.polity.reign?.rulers.map((r: { id: string }) => r.id) ?? [];
    expect(rulers(await view(1))).toEqual(["augustus"]);
    expect(rulers(await view(200))).toEqual([]);
    expect(rulers(await view(320))).toEqual(["constantine-the-great"]);

    const v320 = await view(320);
    const capital = v320.fields.find((f: { key: string }) => f.key === "capital");
    expect(capital.current.text).toBe("Rome");
    expect(capital.history.map((h: { text: string }) => h.text)).toEqual(["Rome", "Constantinople"]);
    expect((await view(331)).fields.find((f: { key: string }) => f.key === "capital").current.text).toBe(
      "Constantinople",
    );
    expect(v320.entry.time).toBe("16 January 27 BC – 4 September 476");
    expect(v320.links["julius-caesar"]).toEqual({ name: "Julius Caesar", exists: true });
    expect(v320.links["constantinople"].name).toBe("Byzantium");
    expect((await view(331)).links["constantinople"].name).toBe("Constantinople");
  });

  it("keeps permanent relations, ends lasting ones with their entries, and shows the end date", async () => {
    const view = async (id: string, year: number) =>
      (await call("GET", url(`/entries/${id}/view?t=${t(year)}`))).body;
    // The personal union "from 1526" is lasting: it ends with the Habsburg Monarchy entry in 1804.
    const habsburg1600 = await view("habsburg-monarchy", 1600);
    const bohemia = habsburg1600.polity.polity.subjects.find(
      (s: any) => s.subject.id === "kingdom-of-bohemia",
    );
    expect(bohemia.kind).toBe("personal union");
    expect(bohemia.current).toBe(true);
    expect((await view("habsburg-monarchy", 1810)).existsAtT).toBe(false);

    // Charles V died in 1558. In 1600 he is still Philip II's father (parentage never ends), but
    // no longer a Habsburg member or a ruler (lasting).
    const charles1600 = await view("charles-v", 1600);
    expect(charles1600.existsAtT).toBe(false);
    const current = charles1600.relations.map((r: any) => r.kind);
    expect(current).not.toContain("member_of");
    expect(charles1600.polity.ruled.map((r: any) => [r.polity.id, r.current])).toEqual([
      ["spain", false],
      ["holy-roman-empire", false],
    ]);
    const sons = charles1600.person.children.flatMap((g: any) => g.children);
    const son = sons.find((c: any) => c.child.id === "philip-ii-of-spain");
    expect(son.current).toBe(true);
    expect(son.child.alive).toBe(false);
    expect(charles1600.allRelations.find((r: any) => r.kind === "member_of").time).toMatch(/1500 – .*1558/);

    // A typed end still wins: Elizabeth and Mary, Queen of Scots, stop being enemies in 1587.
    const enemies = async (year: number) =>
      (await view("elizabeth-i", year)).person.bonds.find((b: any) => b.other.id === "mary-queen-of-scots")
        ?.informal?.labels;
    expect(await enemies(1580)).toEqual(["enemy"]);
    expect(await enemies(1590)).toBeUndefined();
  });

  it("lists the events someone took part in with full date ranges", async () => {
    const view = (await call("GET", url(`/entries/charles-v/view?t=${t(1520)}`))).body;
    const events = view.participation.map((p: any) => p.other.id);
    expect(events.indexOf("diet-of-worms")).toBeLessThan(events.indexOf("battle-of-pavia"));
    const worms = view.participation.find((p: any) => p.other.id === "diet-of-worms");
    expect(worms.time).toBe("28 January 1521 – 25 May 1521");
    expect(view.relations.some((r: any) => r.kind === "participated_in")).toBe(false);
    const war = (await call("GET", url(`/entries/thirty-years-war/view?t=${t(1620)}`))).body;
    expect(war.subEvents.find((e: any) => e.id === "defenestration-of-prague").date).toBe("23 May 1618");
    expect(war.entry.time).toBe("1618 – 1648");
  });

  it("tells the slider which years the world covers", async () => {
    const world = (await call("GET", url())).body;
    // From the first event to the last, not from the 10000 BC start of the continents.
    expect(world.span.start).toBeLessThan(t(-300));
    expect(world.span.start).toBeGreaterThan(t(-1000));
    expect(world.span.end).toBeGreaterThanOrEqual(t(1815));
    expect(world.missingStart).toBe(0);
  });

  it("searches among what exists at a date and says how many matches it hid", async () => {
    const at1800 = (await call("GET", url(`/search?q=roman&at=${t(1800)}`))).body;
    expect(at1800.hits.map((h: { id: string }) => h.id)).not.toContain("roman-empire");
    expect(at1800.hidden).toBeGreaterThan(0);
    const all = (await call("GET", url(`/search?q=roman`))).body;
    expect(all.hits.map((h: { id: string }) => h.id)).toContain("roman-empire");
    expect(all.hidden).toBe(0);
    const napoleon = (await call("GET", url(`/search?q=napoleon&at=${t(420)}`))).body;
    expect(napoleon.hits).toEqual([]);
  });

  it("insists on a start date for in-world entries, not for notes", async () => {
    const bad = await call("POST", url("/entries"), { type: "city", title: "Nowhere" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/start date/);
    expect((await call("POST", url("/entries"), { type: "note", title: "Ideas" })).status).toBe(201);
    const ok = await call("POST", url("/entries"), { type: "city", title: "Somewhere", time: "1200.." });
    expect(ok.status).toBe(201);
    const cleared = await call("PATCH", url(`/entries/${ok.body.id}`), { time: "" });
    expect(cleared.status).toBe(400);
    expect((await call("GET", url("/missing-start"))).body).toEqual([]);
  });

  it("lists and counts only what exists at a date when asked", async () => {
    const at1600 = (await call("GET", url(`/entries?type=character&at=${t(1600)}&limit=500`))).body;
    const ids = at1600.items.map((e: { id: string }) => e.id);
    expect(ids).toContain("galileo");
    expect(ids).not.toContain("julius-caesar");
    const all = (await call("GET", url(`/entries?type=character&limit=500`))).body;
    expect(all.total).toBeGreaterThan(at1600.total);
    const counts = (await call("GET", url(`/counts?t=${t(1600)}`))).body;
    expect(counts.person).toBe(at1600.total);
  });

  it("shows breadcrumbs, children, events and backlinks", async () => {
    const v = (await call("GET", url(`/entries/constantinople/view?t=${t(1500)}`))).body;
    expect(v.breadcrumb.map((b: { id: string }) => b.id)).toEqual([
      "earth",
      "europe",
      "balkans",
      "constantinople",
    ]);
    expect(v.events.map((e: { id: string }) => e.id)).toEqual([
      "founding-of-constantinople",
      "east-west-schism",
      "fall-of-constantinople",
    ]);
    expect(v.backlinks.map((b: { id: string }) => b.id).sort()).toEqual(["byzantine-empire", "roman-empire"]);
    expect(v.entry.aliases).toEqual([
      { name: "Byzantium", time: "until 10 May 330" },
      { name: "Istanbul", time: "from 1930" },
    ]);
    const europe = (await call("GET", url(`/entries/europe/view?t=${t(1500)}`))).body;
    expect(europe.children.map((c: { id: string }) => c.id)).toContain("france");
    expect(europe.children.map((c: { id: string }) => c.id)).not.toContain("roman-empire");
  });

  it("shows sub-events and the location of an event", async () => {
    const v = (await call("GET", url(`/entries/punic-wars/view?t=0`))).body;
    expect(v.subEvents.map((e: { id: string }) => e.id)).toEqual([
      "second-punic-war",
      "destruction-of-carthage",
    ]);
    expect(v.location.id).toBe("europe");
    expect(v.participation.filter((r: { label: string }) => r.label === "had participant").length).toBe(2);
    expect(v.relations.some((r: { kind: string }) => r.kind === "participated_in")).toBe(false);
  });

  it("creates a page that links another, then edits it and keeps the history", async () => {
    const body = bodyFromMarkup("Sculpted for [[louis-xiv]] in [[paris]].", () => undefined);
    const created = await call("POST", url("/entries"), {
      type: "artifact",
      title: "Bust of the King",
      time: "1665..",
      body,
      tags: ["art"],
    });
    expect(created.status).toBe(201);
    const id = created.body.id;
    const louis = (await call("GET", url(`/entries/louis-xiv/view?t=${t(1700)}`))).body;
    expect(louis.backlinks.map((b: { id: string }) => b.id)).toContain(id);

    const edited = await call("PATCH", url(`/entries/${id}`), { title: "Bust of Louis XIV", importance: 2 });
    expect(edited.body).toMatchObject({ title: "Bust of Louis XIV", importance: 2, time: "1665.." });
    const revs = (await call("GET", url(`/entries/${id}/revisions`))).body;
    expect(revs).toHaveLength(2);
    const first = revs.at(-1).id;
    expect((await call("GET", url(`/entries/${id}/revisions/${first}`))).body.title).toBe("Bust of the King");
    const restored = await call("POST", url(`/entries/${id}/revisions/${first}/restore`));
    expect(restored.body.title).toBe("Bust of the King");
    expect((await call("GET", url(`/search?q=bust`))).body.hits[0].id).toBe(id);

    expect((await call("DELETE", url(`/entries/${id}`))).status).toBe(204);
    expect((await call("GET", url(`/entries/${id}/view`))).status).toBe(404);
  });

  it("gives every imported entry a first version to go back to", async () => {
    const revs = (await call("GET", url("/entries/galileo/revisions"))).body;
    expect(revs.length).toBeGreaterThanOrEqual(1);
    const original = revs.at(-1).id;
    await call("PATCH", url("/entries/galileo"), { summary: "Changed." });
    await call("POST", url(`/entries/galileo/revisions/${original}/restore`));
    expect((await call("GET", url("/entries/galileo"))).body.summary).toBe("Astronomer and physicist.");
  });

  it("adds a dated relation, shows it only in its years, then deletes it", async () => {
    await call("POST", url("/entries"), {
      id: "hadrian",
      type: "character",
      title: "Hadrian",
      time: "76-01-24..138-07-10",
    });
    const created = await call("POST", url("/relations"), {
      kind: "ruler_of",
      from: "hadrian",
      to: "roman-empire",
      time: "117-08-08..138-07-10",
      role: "Emperor",
    });
    expect(created.status).toBe(201);
    const rulersAt = async (year: number) =>
      (await call("GET", url(`/entries/roman-empire/view?t=${t(year)}`))).body.relations
        .filter((r: { kind: string }) => r.kind === "ruler_of")
        .map((r: { other: { id: string }; role: string }) => [r.other.id, r.role]);
    expect(await rulersAt(120)).toEqual([["hadrian", "Emperor"]]);
    expect(await rulersAt(200)).toEqual([]);
    expect((await call("DELETE", url(`/relations/${created.body.id}`))).status).toBe(204);
    expect(await rulersAt(120)).toEqual([]);
    expect((await call("DELETE", url(`/relations/${created.body.id}`))).status).toBe(404);
    const bad = await call("POST", url("/relations"), { kind: "ruler_of", from: "hadrian", to: "nowhere" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/nowhere/);
  });

  it("rejects invalid entries with readable errors", async () => {
    const bad = await call("POST", url("/entries"), { type: "city", title: "Atlantis", time: "1900-02-29" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/Date: Day 29/);
    expect((await call("POST", url("/entries"), { type: "city" })).body.error).toMatch(/^title/);
    expect((await call("PATCH", url("/entries/paris"), { colour: "red" })).status).toBe(400);
  });
});

describe("calendars", () => {
  it("edits the Julian calendar keeping labels", async () => {
    const meta = (await call("GET", `/api/worlds/${earthId}`)).body;
    const julian = meta.calendars.find((c: { id: string }) => c.id === "julian");
    const res = await call("PUT", `/api/worlds/${earthId}/calendars/julian`, {
      definition: { ...julian, name: "Julian (Old Style)" },
      mode: "keep-labels",
    });
    expect(res.status).toBe(200);
    expect(res.body.calendars.find((c: { id: string }) => c.id === "julian").name).toBe("Julian (Old Style)");
    const state = (await call("GET", `/api/worlds/${earthId}/entries/fall-of-constantinople`)).body;
    expect(state.time).toBe("julian:1453-04-06..julian:1453-05-29");
  });

  it("refuses a calendar whose id does not match", async () => {
    const res = await call("PUT", `/api/worlds/${earthId}/calendars/julian`, { definition: { id: "other" } });
    expect(res.status).toBe(400);
  });
});

describe("transitions", () => {
  const url = (path = "") => `/api/worlds/${earthId}${path}`;
  const view = async (id: string, year: number) =>
    (await call("GET", url(`/entries/${id}/view?t=${t(year)}`))).body;

  it("shows how the Carolingian Empire ended and where West Francia came from", async () => {
    const carolingian = await view("carolingian-empire", 820);
    expect(carolingian.fate.kind).toBe("split");
    expect(carolingian.fate.date).toBe("10 August 843");
    expect(carolingian.fate.after.map((r: any) => r.id)).toEqual([
      "west-francia",
      "middle-francia",
      "east-francia",
    ]);
    expect(carolingian.fate.event.id).toBe("treaty-of-verdun");
    const west = await view("west-francia", 900);
    expect(west.origin.kind).toBe("split");
    expect(west.fate.after.map((r: any) => r.id)).toEqual(["kingdom-of-france"]);
    expect(west.lineage.predecessors.map((r: any) => r.id)).toEqual(["carolingian-empire"]);
    expect(west.lineage.successors.map((r: any) => r.id)).toEqual(["kingdom-of-france"]);
  });

  it("lists what an entry lost or gained while it carried on", async () => {
    const france = await view("kingdom-of-france", 1600);
    expect(france.fate).toBeNull();
    expect(france.changes.map((c: any) => `${c.kind}:${c.role}:${c.before[0].id}`)).toContain(
      "absorption:gained:duchy-of-brittany",
    );
  });

  it("exports and lists transitions", async () => {
    const exported = (await call("GET", url("/export"))).body;
    expect(exported.data.transitions.length).toBeGreaterThanOrEqual(14);
    const ofFrance = (await call("GET", url("/transitions?entry=kingdom-of-france"))).body;
    expect(ofFrance.map((x: any) => x.kind).sort()).toEqual(["absorption", "succession"]);
  });

  it("adds a split and moves the entries' dates to agree with it", async () => {
    const mk = async (id: string, time: string) =>
      call("POST", url("/entries"), { id, type: "state", title: id, time });
    await mk("test-federation", "1800..");
    await mk("test-north", "1900..");
    await mk("test-south", "1900..");
    const res = await call("POST", url("/transitions"), {
      kind: "split",
      date: "1850-03-01",
      before: [{ entry: "test-federation" }],
      after: [{ entry: "test-north" }, { entry: "test-south", note: "keeps the coast" }],
    });
    expect(res.status).toBe(201);
    expect(res.body.issues).toEqual([]);
    expect(res.body.changed.sort()).toEqual(["test-federation", "test-north", "test-south"]);
    // A transition on a day ends the old entry the day before.
    expect((await call("GET", url("/entries/test-federation"))).body.time).toBe("1800..1850-02-28");
    expect((await call("GET", url("/entries/test-north"))).body.time).toBe("1850-03-01..");
    const federation = await view("test-federation", 1849);
    expect(federation.fate.after[1].note).toBe("keeps the coast");
    expect((await view("test-federation", 1851)).existsAtT).toBe(false);

    // Without syncing, dates stay and the problems come back as issues.
    await mk("test-east", "1700..");
    const kept = await call("PUT", url(`/transitions/${res.body.id}`), {
      kind: "split",
      date: "1850-03-01",
      before: [{ entry: "test-federation" }],
      after: [{ entry: "test-north" }, { entry: "test-south" }, { entry: "test-east" }],
      syncDates: false,
    });
    expect(kept.status).toBe(200);
    expect(kept.body.issues.map((i: any) => `${i.code}:${i.entry}`)).toEqual(["should-begin:test-east"]);
    expect((await call("GET", url("/entries/test-east"))).body.time).toBe("1700..");

    expect((await call("DELETE", url(`/transitions/${res.body.id}`))).status).toBe(204);
    expect((await view("test-federation", 1849)).fate).toBeNull();
  });

  it("refuses a transition with the wrong number of entries", async () => {
    const res = await call("POST", url("/transitions"), {
      kind: "merger",
      date: "1900",
      before: [{ entry: "test-north" }],
      after: [{ entry: "test-south" }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/merger needs at least 2/);
  });
});
