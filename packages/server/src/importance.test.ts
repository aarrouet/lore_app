import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IMPORTANCE_LEVELS } from "@lore/core";
import { buildApp } from "./app.js";

const app = buildApp({ worldsDir: mkdtempSync(join(tmpdir(), "lore-importance-")) });
async function call(method: "GET" | "POST" | "PATCH", url: string, payload?: object) {
  const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });
  return { status: res.statusCode, body: res.body ? res.json() : undefined };
}

describe("importance on ten levels", () => {
  it("names ten levels from insignificant to cosmic", () => {
    expect(IMPORTANCE_LEVELS.map((l) => l.id)).toEqual([
      "insignificant",
      "personal",
      "circle",
      "community",
      "local",
      "regional",
      "realm",
      "continental",
      "world",
      "cosmic",
    ]);
  });

  it("keeps every level, starts new entries as Local, and converts older exports' stars", async () => {
    const W = (await call("POST", "/api/worlds", { name: "Scale" })).body.id;
    const u = (p: string) => `/api/worlds/${W}${p}`;
    await call("POST", u("/entries"), { id: "gods", type: "group", title: "Gods", time: "0.." });
    expect((await call("GET", u("/entries/gods"))).body.importance).toBe(5);
    await call("PATCH", u("/entries/gods"), { importance: 10 });
    expect((await call("GET", u("/entries/gods"))).body.importance).toBe(10);
    expect((await call("PATCH", u("/entries/gods"), { importance: 11 })).status).toBe(400);

    const exported = (await call("GET", u("/export"))).body;
    expect(exported.data.importanceScale).toBe(10);
    const copy = (await call("POST", "/api/worlds/import", { ...exported, name: "Copy" })).body.id;
    expect((await call("GET", `/api/worlds/${copy}/entries/gods`)).body.importance).toBe(10);

    // An export from before: 1-5 stars, no scale.
    const { importanceScale: _, ...data } = exported.data;
    const old = {
      ...exported,
      name: "Old",
      data: { ...data, entries: data.entries.map((e: object) => ({ ...e, importance: 4 })) },
    };
    const back = (await call("POST", "/api/worlds/import", old)).body.id;
    expect((await call("GET", `/api/worlds/${back}/entries/gods`)).body.importance).toBe(7);
  });
});

describe("scale banks", () => {
  it("rates notability and reach on the same ten levels, and moves older picks to them", async () => {
    const W = (await call("POST", "/api/worlds", { name: "Banks" })).body.id;
    const u = (p: string) => `/api/worlds/${W}${p}`;
    const lib = (await call("GET", u("/library"))).body;
    for (const slot of ["notability", "place-notability", "group-reach"])
      expect(
        lib.blocks.filter((b: { slot: string }) => b.slot === slot).map((b: { name: string }) => b.name),
      ).toEqual(IMPORTANCE_LEVELS.map((l) => l.name).reverse());
    // An export from before, with an old Reach pick.
    await call("POST", u("/entries"), { id: "hansa", type: "group", title: "Hansa", time: "0.." });
    await call("POST", u("/picks"), { entry: "hansa", block: "greach-continental" });
    const exported = (await call("GET", u("/export"))).body;
    const data = JSON.parse(
      JSON.stringify(exported.data).replaceAll('"greach-continental"', '"greach-international"'),
    );
    const back = (await call("POST", "/api/worlds/import", { ...exported, name: "Old", data })).body.id;
    const picks = (await call("GET", `/api/worlds/${back}/export`)).body.data.blocks.picks;
    expect(
      picks.filter((p: { entry: string }) => p.entry === "hansa").map((p: { block: string }) => p.block),
    ).toEqual(["greach-continental"]);
  });
});
