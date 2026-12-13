/** Layers, zones (parts of a place) and coverages (what covers a place). */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { WorldRegistry } from "../db/registry.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });

export function territoryRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const world = (params: unknown) => registry.world(WorldParams.parse(params).world);
    /** Run a change and mark the world as edited. */
    const change = <T>(params: unknown, fn: (w: ReturnType<WorldRegistry["world"]>) => T): T => {
      const { world: id } = WorldParams.parse(params);
      const out = fn(registry.world(id));
      registry.touch(id);
      return out;
    };
    const idOf = (params: unknown) => IdParams.parse(params).id;

    /* ------------------------------ layers ----------------------------- */
    app.get("/api/worlds/:world/layers", async (req) => ({ items: world(req.params).territory.layers() }));
    app.post("/api/worlds/:world/layers", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.territory.createLayer(req.body as never)) }),
    );
    app.put("/api/worlds/:world/layers/:id", async (req) => {
      change(req.params, (w) => w.territory.updateLayer(idOf(req.params), req.body as never));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/layers/:id", async (req) => ({
      removedCoverages: change(req.params, (w) => w.territory.deleteLayer(idOf(req.params))),
    }));

    /* ------------------------------- zones ----------------------------- */
    app.post("/api/worlds/:world/zones", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.territory.createZone(req.body as never)) }),
    );
    app.put("/api/worlds/:world/zones/:id", async (req) => {
      change(req.params, (w) => w.territory.updateZone(idOf(req.params), req.body as never));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/zones/:id", async (req, reply) => {
      change(req.params, (w) => w.territory.deleteZone(idOf(req.params)));
      return reply.code(204).send();
    });
    /** The zone becomes a place inside its place; its coverages move with it. */
    app.post("/api/worlds/:world/zones/:id/promote", async (req, reply) =>
      reply.code(201).send({
        id: change(req.params, (w) => w.territory.promoteZone(idOf(req.params), req.body as never)),
      }),
    );

    /* ----------------------------- coverages --------------------------- */
    app.post("/api/worlds/:world/coverages", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.territory.createCoverage(req.body as never)) }),
    );
    app.put("/api/worlds/:world/coverages/:id", async (req) => {
      change(req.params, (w) => w.territory.updateCoverage(idOf(req.params), req.body as never));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/coverages/:id", async (req, reply) => {
      change(req.params, (w) => w.territory.deleteCoverage(idOf(req.params)));
      return reply.code(204).send();
    });
    /** Every coverage problem in the world: shares above 100%, two direct rulers at once... */
    app.get("/api/worlds/:world/coverage-issues", async (req) => ({
      items: world(req.params).territory.issues(),
    }));
  };
}
