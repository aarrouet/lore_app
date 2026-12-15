/** An event's participants, places and things, its named sides, and the changes it explains. */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { WorldRegistry } from "../db/registry.js";
import type { WorldDb } from "../db/world-db.js";
import { changeCandidates } from "../wiki/event.js";
import { makeFormatter } from "../wiki/view.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });
const ChangeParams = IdParams.extend({ kind: z.string().min(1), row: z.string().min(1) });

export function eventRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const change = <T>(params: unknown, fn: (w: WorldDb) => T): T => {
      const { world: id } = WorldParams.parse(params);
      const out = fn(registry.world(id));
      registry.touch(id);
      return out;
    };

    app.post("/api/worlds/:world/entries/:id/event-parts", async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      return reply.code(201).send({ id: change(req.params, (w) => w.events.addPart(id, req.body as never)) });
    });
    app.put("/api/worlds/:world/event-parts/:id", async (req) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.events.updatePart(id, req.body as never));
      return { id };
    });
    app.delete("/api/worlds/:world/event-parts/:id", async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.events.removePart(id));
      return reply.code(204).send();
    });
    app.put("/api/worlds/:world/entries/:id/event-sides", async (req) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.events.setSides(id, req.body));
      return { id };
    });
    app.get("/api/worlds/:world/entries/:id/event-changes/candidates", async (req) => {
      const { world, id } = IdParams.parse(req.params);
      const { t } = z.object({ t: z.coerce.number().int().default(0) }).parse(req.query);
      const w = registry.world(world);
      w.getEntry(id);
      return { items: changeCandidates(w, id, t, makeFormatter(w)) };
    });
    app.post("/api/worlds/:world/entries/:id/event-changes", async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.events.linkChange(id, req.body));
      return reply.code(201).send({ id });
    });
    app.delete("/api/worlds/:world/entries/:id/event-changes/:kind/:row", async (req, reply) => {
      const { id, kind, row } = ChangeParams.parse(req.params);
      change(req.params, (w) => w.events.unlinkChange(id, { kind, row }));
      return reply.code(204).send();
    });
  };
}
