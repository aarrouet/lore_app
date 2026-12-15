import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

const app = buildApp({ worldsDir: mkdtempSync(join(tmpdir(), "lore-tree-")) });
const get = async (url: string) => (await app.inject({ method: "GET", url })).json();
let W = "";

beforeAll(async () => {
  W = (
    await app.inject({ method: "POST", url: "/api/worlds", payload: { name: "E", template: "earth" } })
  ).json().id;
});

describe("nested list and linked entries", () => {
  it("lists every place of a type with its parents", async () => {
    const tree = await get(`/api/worlds/${W}/entries/tree?type=place`);
    expect(tree.items.length).toBe(tree.total);
    const paris = tree.items.find((e: any) => e.id === "paris");
    expect(paris.parents.length).toBeGreaterThan(0);
    expect(tree.items.some((e: any) => e.parents.length === 0)).toBe(true);
  });

  it("gathers what an entry's page links to, each with how", async () => {
    const { items } = await get(`/api/worlds/${W}/entries/catholicism/linked`);
    expect(items.length).toBeGreaterThan(3);
    expect(items.every((e: any) => e.id !== "catholicism" && e.via.length > 0)).toBe(true);
  });
});
