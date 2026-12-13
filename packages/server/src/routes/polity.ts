/** Members, reigns, offices and subject links of polities. */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { WorldRegistry } from "../db/registry.js";
import type { WorldDb } from "../db/world-db.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });

type Table = "memberships" | "reigns" | "offices" | "subject_links";

export function polityRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const change = <T>(params: unknown, fn: (w: WorldDb) => T): T => {
      const { world: id } = WorldParams.parse(params);
      const out = fn(registry.world(id));
      registry.touch(id);
      return out;
    };
    const idOf = (params: unknown) => IdParams.parse(params).id;

    /** POST creates, PUT replaces, DELETE removes; the same for each kind of row. */
    const crud = (
      path: string,
      table: Table,
      create: (w: WorldDb, body: never) => string,
      update: (w: WorldDb, id: string, body: never) => void,
    ) => {
      app.post(`/api/worlds/:world/${path}`, async (req, reply) =>
        reply.code(201).send({ id: change(req.params, (w) => create(w, req.body as never)) }),
      );
      app.put(`/api/worlds/:world/${path}/:id`, async (req) => {
        change(req.params, (w) => update(w, idOf(req.params), req.body as never));
        return { id: idOf(req.params) };
      });
      app.delete(`/api/worlds/:world/${path}/:id`, async (req, reply) => {
        change(req.params, (w) => w.polity.remove(table, idOf(req.params)));
        return reply.code(204).send();
      });
    };
    crud(
      "memberships",
      "memberships",
      (w, b) => w.polity.createMembership(b),
      (w, id, b) => w.polity.updateMembership(id, b),
    );
    crud(
      "reigns",
      "reigns",
      (w, b) => w.polity.createReign(b),
      (w, id, b) => w.polity.updateReign(id, b),
    );
    crud(
      "offices",
      "offices",
      (w, b) => w.polity.createOffice(b),
      (w, id, b) => w.polity.updateOffice(id, b),
    );
    crud(
      "subject-links",
      "subject_links",
      (w, b) => w.polity.createSubject(b),
      (w, id, b) => w.polity.updateSubject(id, b),
    );

    /** Every polity problem in the world: overlapping reigns, a faith living nowhere it is... */
    app.get("/api/worlds/:world/polity-issues", async (req) => ({
      items: registry.world(WorldParams.parse(req.params).world).polity.issues(),
    }));
  };
}
