/** The block library, picks, presets, copies and the compare view. */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { WorldRegistry } from "../db/registry.js";
import type { WorldDb } from "../db/world-db.js";
import { blockSummary, compareView } from "../wiki/blocks.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });
const CompareQuery = z.object({
  a: z.string().min(1),
  b: z.string().min(1),
  t: z.coerce.number().int().optional(),
});

export function blockRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const world = (params: unknown) => registry.world(WorldParams.parse(params).world);
    const change = <T>(params: unknown, fn: (w: WorldDb) => T): T => {
      const { world: id } = WorldParams.parse(params);
      const out = fn(registry.world(id));
      registry.touch(id);
      return out;
    };
    const idOf = (params: unknown) => IdParams.parse(params).id;

    /** Slots, blocks (with how many picks use each) and presets. */
    app.get("/api/worlds/:world/library", async (req) => {
      const w = world(req.params);
      const blocks = w.blocks.blocks();
      const names = new Map(blocks.map((b) => [b.id, b.name]));
      const usage = w.blocks.usage();
      return {
        slots: w.blocks.slots(),
        blocks: blocks.map((b) => ({
          ...blockSummary(b, names),
          incompatible: b.incompatible,
          opposite: b.opposite ?? null,
          page: b.page ?? null,
          used: usage[b.id] ?? 0,
        })),
        presets: w.blocks.presets(),
      };
    });
    app.post("/api/worlds/:world/blocks", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.blocks.createBlock(req.body as never)) }),
    );
    app.put("/api/worlds/:world/blocks/:id", async (req) => {
      change(req.params, (w) => w.blocks.updateBlock(idOf(req.params), req.body as never));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/blocks/:id", async (req) => ({
      removedPicks: change(req.params, (w) => w.blocks.deleteBlock(idOf(req.params))),
    }));

    app.post("/api/worlds/:world/picks", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.blocks.createPick(req.body as never)) }),
    );
    app.put("/api/worlds/:world/picks/:id", async (req) => {
      change(req.params, (w) => w.blocks.updatePick(idOf(req.params), req.body as never));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/picks/:id", async (req, reply) => {
      change(req.params, (w) => w.blocks.deletePick(idOf(req.params)));
      return reply.code(204).send();
    });

    /** Fill an entry's slots from a preset. */
    app.post("/api/worlds/:world/entries/:id/apply-preset", async (req, reply) =>
      reply
        .code(201)
        .send({ ids: change(req.params, (w) => w.blocks.applyPreset(idOf(req.params), req.body as never)) }),
    );
    /** Copy another entry's picks onto this one ("new faith from..."). */
    app.post("/api/worlds/:world/entries/:id/copy-picks", async (req, reply) =>
      reply
        .code(201)
        .send({ ids: change(req.params, (w) => w.blocks.copyPicks(idOf(req.params), req.body as never)) }),
    );

    /** Two entries side by side, slot by slot. */
    app.get("/api/worlds/:world/compare", async (req) => {
      const w = world(req.params);
      const q = CompareQuery.parse(req.query);
      const t = q.t ?? null;
      const ref = (id: string) => ({
        id,
        name: t === null ? w.getEntry(id).title : w.nameAt(id, t),
        type: w.getEntry(id).type,
      });
      return compareView(w, q.a, q.b, t, ref);
    });

    app.get("/api/worlds/:world/block-issues", async (req) => ({ items: world(req.params).blocks.issues() }));
  };
}
