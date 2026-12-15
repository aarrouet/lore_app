import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

const app = buildApp({ worldsDir: mkdtempSync(join(tmpdir(), "lore-events-")) });
async function call(method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH", url: string, payload?: object) {
  const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });
  return { status: res.statusCode, body: res.body ? res.json() : undefined };
}
let W = "";
const u = (p: string) => `/api/worlds/${W}${p}`;
const post = async (path: string, body: object) => {
  const res = await call("POST", u(path), body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const entry = (id: string, type: string, extra: object = {}) =>
  post("/entries", { id, type, title: id, time: "1000..", ...extra });
const view = async (id: string) => (await call("GET", u(`/entries/${id}/view?t=0`))).body;

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Events" })).body.id;
  await entry("bohemia", "place");
  await entry("prague", "place", { parents: [{ parent: "bohemia" }] });
  await entry("frederick", "person", { time: "1596..1632" });
  await entry("tilly", "person", { time: "1559..1632" });
  await entry("league", "group");
  await entry("kingdom", "state", { time: "1198.." });
  await entry("war", "war", { title: "Thirty Years' War", time: "1618..1648" });
  await entry("white-mountain", "event", {
    title: "Battle of White Mountain",
    time: "1620",
    location: "prague",
    parentEvent: "war",
  });
});

describe("event kinds", () => {
  it("offers twelve kinds with subkinds, and makes old types kinds", async () => {
    const lib = (await call("GET", u("/library"))).body;
    expect(lib.blocks.filter((b: { slot: string }) => b.slot === "event-kind").length).toBe(12);
    expect(lib.presets.some((p: { name: string }) => p.name === "Pitched battle")).toBe(true);
    // Creating a "war" makes an Event of the Conflict kind and the War subkind.
    const war = (await call("GET", u("/entries/war"))).body;
    expect(war.type).toBe("event");
    const v = await view("war");
    expect(v.event.kind).toBe("evkind-conflict");
    expect(v.event.subkind).toBe("evsub-war");
    expect((await call("GET", u("/entries?type=war"))).body.items.map((e: { id: string }) => e.id)).toEqual([
      "war",
    ]);
    // The nested list sorts events by kind, then subkind.
    const tree = (await call("GET", u("/entries/tree?type=event"))).body;
    expect(tree.items.find((e: { id: string }) => e.id === "war").kinds).toEqual(["Conflict", "War"]);
  });
});

describe("participants, places and sides", () => {
  it("keeps roles, sides and places, warns, and shows on the life timeline", async () => {
    await call("PUT", u("/entries/white-mountain/event-sides"), {
      sides: [
        { name: "Bohemian Estates", result: "lost" },
        { name: "Catholic League", result: "won", forces: 25000 },
      ],
    });
    await post("/entries/white-mountain/event-parts", {
      entry: "frederick",
      role: "commander",
      side: "Bohemian Estates",
      outcome: "fled",
    });
    await post("/entries/white-mountain/event-parts", {
      entry: "tilly",
      role: "commander",
      side: "Catholic League",
    });
    await post("/entries/white-mountain/event-parts", { entry: "league", side: "Catholic League" });
    await post("/entries/white-mountain/event-parts", { entry: "bohemia", part: "place", role: "theatre" });
    expect(
      (await call("POST", u("/entries/white-mountain/event-parts"), { entry: "tilly", part: "place" }))
        .status,
    ).toBe(400);
    const v = await view("white-mountain");
    expect(v.event.sides.map((s: { name: string }) => s.name)).toEqual([
      "Bohemian Estates",
      "Catholic League",
    ]);
    expect(
      v.event.participants.map((p: { entry: { id: string }; side: string }) => [p.entry.id, p.side]),
    ).toEqual([
      ["frederick", "Bohemian Estates"],
      ["tilly", "Catholic League"],
      ["league", "Catholic League"],
    ]);
    expect(v.event.places[0].role).toBe("theatre");
    expect(v.event.suggestions.roles).toContain("commander");
    // Renaming a side moves its participants; dropping it leaves them with none.
    await call("PUT", u("/entries/white-mountain/event-sides"), {
      sides: [
        { name: "Bohemian rebels", result: "lost" },
        { name: "Catholic League", result: "won" },
      ],
    });
    expect((await view("white-mountain")).event.participants[0].side).toBe("Bohemian rebels");

    const life = (await view("tilly")).participation;
    expect(life.map((p: { event: { id: string }; role: string }) => [p.event.id, p.role])).toEqual([
      ["white-mountain", "commander"],
    ]);
    // Research: Tilly is tagged with the battle, and a filter on Bohemia finds it and him.
    const within = (await call("GET", u("/entries?within=bohemia"))).body.items.map(
      (e: { id: string }) => e.id,
    );
    expect(within).toEqual(expect.arrayContaining(["white-mountain", "tilly", "frederick"]));
    // The export keeps them, and so does a copy.
    const exported = (await call("GET", u("/export"))).body;
    const d = exported.data.events.find((x: { entry: string }) => x.entry === "white-mountain");
    expect(d.parts.length).toBe(4);
    const copy = (await call("POST", "/api/worlds/import", { ...exported, name: "Copy" })).body.id;
    const cv = (await call("GET", `/api/worlds/${copy}/entries/white-mountain/view?t=0`)).body;
    expect(cv.event.sides[1].forces).toBeUndefined();
    expect(cv.event.participants.length).toBe(3);
  });

  it("turns took-part-in relations from older exports into participants", async () => {
    const exported = (await call("GET", u("/export"))).body;
    const data = {
      ...exported.data,
      relationKinds: [
        ...exported.data.relationKinds,
        {
          id: "participated_in",
          forward: "took part in",
          reverse: "had participant",
          category: "event",
          symmetric: false,
        },
      ],
      types: [...exported.data.types, { id: "battle", name: "Battle", family: "time", parent: "event" }],
      entries: exported.data.entries.map((e: { id: string }) =>
        e.id === "white-mountain" ? { ...e, type: "battle" } : e,
      ),
      blocks: {
        ...exported.data.blocks,
        picks: exported.data.blocks.picks.filter((p: { entry: string }) => p.entry !== "white-mountain"),
      },
      relations: [
        ...exported.data.relations,
        { id: "old-1", kind: "participated_in", from: "frederick", to: "war", role: "king" },
      ],
    };
    const back = (await call("POST", "/api/worlds/import", { ...exported, name: "Old", data })).body.id;
    const v = (await call("GET", `/api/worlds/${back}/entries/war/view?t=0`)).body;
    expect(v.event.participants.map((p: { role: string }) => p.role)).toEqual(["king"]);
    const kinds = (await call("GET", `/api/worlds/${back}`)).body.relationKinds.map(
      (k: { id: string }) => k.id,
    );
    expect(kinds).not.toContain("participated_in");
    // An old Battle is an Event of the Conflict kind, Battle subkind.
    const b = (await call("GET", `/api/worlds/${back}/entries/white-mountain/view?t=0`)).body;
    expect([b.entry.type, b.event.kind, b.event.subkind]).toEqual([
      "event",
      "evkind-conflict",
      "evsub-battle",
    ]);
  });
});

describe("what an event changed", () => {
  it("links changes, offers those dated near it, and warns", async () => {
    const reign = await post("/reigns", { polity: "kingdom", rulers: ["frederick"], time: "1619..1620" });
    const candidates = (await call("GET", u("/entries/white-mountain/event-changes/candidates?t=0"))).body
      .items;
    expect(candidates.some((c: { kind: string; row: string }) => c.kind === "reign" && c.row === reign)).toBe(
      true,
    );
    await post("/entries/white-mountain/event-changes", { kind: "reign", row: reign });
    let v = await view("white-mountain");
    expect(v.event.changes.map((c: { kind: string }) => c.kind)).toEqual(["reign"]);
    expect(v.event.warnings).toEqual([]);
    // Frederick's start is far from the battle: linking it warns.
    await post("/entries/white-mountain/event-changes", { kind: "start", row: "frederick" });
    v = await view("white-mountain");
    expect(v.event.warnings.some((w: string) => w.includes("dated away"))).toBe(true);
    await call("DELETE", u("/entries/white-mountain/event-changes/start/frederick"));
    expect((await view("white-mountain")).event.changes.length).toBe(1);
  });

  it("warns about a participant not alive, an event outside its parent, and a lonely treaty", async () => {
    await entry("peace", "treaty", { title: "Peace of Prague", time: "1660", parentEvent: "war" });
    await post("/entries/peace/event-parts", { entry: "tilly", role: "signatory" });
    const w = (await view("peace")).event.warnings.join(" | ");
    expect(w).toContain("tilly is not alive");
    expect(w).toContain("outside Thirty Years' War");
    expect(w).toContain("two signatories");
  });
});
