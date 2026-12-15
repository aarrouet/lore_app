import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { GREGORIAN_STANDARD, compileCalendar, fromCalendarDate } from "@lore/core";
import { buildApp } from "./app.js";

const app = buildApp({ worldsDir: mkdtempSync(join(tmpdir(), "lore-research-")) });
const t = (year: number) => fromCalendarDate({ year }, compileCalendar(GREGORIAN_STANDARD));
async function call(method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) {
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
  post("/entries", { id, type, title: id, time: "0..", ...extra });
const titles = async (q: string) =>
  ((await call("GET", u(`/entries?${q}`))).body.items as { id: string }[]).map((e) => e.id).sort();

beforeAll(async () => {
  W = (await call("POST", "/api/worlds", { name: "Research" })).body.id;
  await entry("europe", "place");
  await entry("france", "place", { parents: [{ parent: "europe" }] });
  await entry("paris", "place", { kind: "form-settlement", parents: [{ parent: "france" }] });
  await entry("florence", "place", { parents: [{ parent: "europe" }] });
  await entry("asia", "place");
  await entry("kingdom", "state");
  await post("/coverages", {
    layer: "control",
    place: "france",
    holder: "kingdom",
    strength: "direct",
    time: "900..1792",
  });
  await entry("catherine", "person");
  await entry("laozi", "person");
  await entry("cosimo", "person", { fields: [{ field: "death_place", value: { entry: "florence" } }] });
  await entry("medici", "group", { kind: "kind-family" });
  await entry("medici-popolani", "group", { kind: "kind-family", parents: [{ parent: "medici" }] });
  await post("/memberships", { polity: "medici-popolani", member: "laozi", standing: "cousin" });
  await post("/research-tags", { entry: "catherine", target: "paris", time: "1533..1589" });
  await entry("council", "event", { location: "florence", time: "1439" });
  await entry("gemistos", "person");
  await post("/entries/council/event-parts", { entry: "gemistos", role: "council member" });
});

describe("research tags", () => {
  it("finds an entry tagged with a place through the places around it", async () => {
    expect(await titles("type=person&within=paris")).toEqual(["catherine"]);
    expect(await titles("type=person&within=europe")).toEqual(["catherine", "cosimo", "gemistos"]);
    expect(await titles("type=place&within=asia")).toEqual(["asia"]);
    // Through an event held in Florence.
    expect(await titles("type=person&within=florence")).toEqual(["cosimo", "gemistos"]);
    // Places inside count too.
    expect(await titles("type=place&within=france")).toEqual(["france", "paris"]);
  });

  it("follows the date of the tag and the land a polity rules", async () => {
    expect(await titles(`type=person&within=paris&at=${t(1560)}`)).toEqual(["catherine"]);
    expect(await titles(`type=person&within=paris&at=${t(1700)}`)).toEqual([]);
    expect(await titles(`type=person&within=kingdom&at=${t(1560)}`)).toEqual(["catherine"]);
    expect(await titles(`type=person&within=kingdom&at=${t(1800)}`)).toEqual([]);
    // A ruler of the kingdom is found from the land it rules, while it rules it.
    await post("/relations", { kind: "ruler_of", from: "laozi", to: "kingdom" });
    expect(await titles(`type=person&within=france&at=${t(1560)}`)).toEqual(["catherine", "laozi"]);
    expect(await titles(`type=person&within=france&at=${t(1800)}`)).toEqual([]);
  });

  it("counts memberships, parent groups and fields as tags, and takes any one of several", async () => {
    expect(await titles("type=person&within=medici")).toEqual(["laozi"]);
    expect(await titles("type=person&within=medici&within=paris")).toEqual(["catherine", "laozi"]);
    const view = (await call("GET", u(`/entries/cosimo/research-tags`))).body;
    expect(view.manual).toEqual([]);
    expect(view.auto[0]).toMatchObject({ target: { id: "florence" }, via: ["Place of death"] });
    const cat = (await call("GET", u(`/entries/catherine/research-tags?t=${t(1600)}`))).body;
    expect(cat.manual[0]).toMatchObject({ target: { id: "paris" }, timeText: "1533..1589", current: false });
  });

  it("refuses bad tags, removes them, and keeps them through export", async () => {
    expect((await call("POST", u("/research-tags"), { entry: "paris", target: "paris" })).body.error).toMatch(
      /itself/,
    );
    const id = await post("/research-tags", { entry: "laozi", target: "asia" });
    const exported = (await call("GET", u("/export"))).body;
    expect(exported.data.researchTags).toHaveLength(2);
    const copy = (await call("POST", "/api/worlds/import", { ...exported, name: "Copy" })).body.id;
    const back = (await call("GET", `/api/worlds/${copy}/export`)).body;
    expect(back.data.researchTags).toHaveLength(2);
    expect((await call("DELETE", u(`/research-tags/${id}`))).status).toBe(204);
    expect(await titles("type=person&within=asia")).toEqual([]);
  });
});
