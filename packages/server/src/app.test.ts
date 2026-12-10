import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

const app = buildApp();
afterAll(() => app.close());

describe("server", () => {
  it("answers the health check", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok" });
  });

  it("previews the Earth world at a given year", async () => {
    const res = await app.inject({ method: "GET", url: "/api/dev/earth?year=1453" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.alive.map((p: { id: string }) => p.id)).toContain("mehmed-ii");
    expect(body.states.map((s: { id: string }) => s.id)).toContain("byzantine-empire");
    expect(body.events.map((e: { id: string }) => e.id)).toContain("fall-of-constantinople");
  });

  it("uses names valid at the chosen year", async () => {
    const res = await app.inject({ method: "GET", url: "/api/dev/earth?year=1750" });
    expect(res.json().states.map((s: { name: string }) => s.name)).toContain("Kingdom of Great Britain");
  });

  it("rejects a year that is not a number", async () => {
    const res = await app.inject({ method: "GET", url: "/api/dev/earth?year=soon" });
    expect(res.statusCode).toBe(400);
  });
});
