/** Research tags: an entry tagged with another, by hand, and the tags that follow from its links. */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { rangeToText } from "@lore/core";
import type { WorldRegistry } from "../db/registry.js";
import type { WorldDb } from "../db/world-db.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });

const held = (r: { valid_start: number | null; valid_end: number | null }, t: number | undefined) =>
  t === undefined ||
  ((r.valid_start === null || r.valid_start <= t) && (r.valid_end === null || r.valid_end > t));

/** An entry's research tags at t: those added by hand, then the automatic ones by target. */
export function researchView(w: WorldDb, id: string, t: number | undefined) {
  const ctx = w.dateContext();
  const ref = (x: string) => {
    const info = w.entryInfo(x);
    return { id: x, name: info?.title ?? x, type: info?.type ?? "" };
  };
  const span = (s: string | null) => (s ? JSON.parse(s) : null);
  const manual = w.research.manual(id).map((r) => ({
    id: r.id,
    target: ref(r.target_id),
    timeText: rangeToText(span(r.start_span), span(r.end_span), ctx),
    current: held(r, t),
  }));
  const auto = new Map<string, { target: ReturnType<typeof ref>; via: string[]; current: boolean }>();
  for (const a of w.research.automatic(id)) {
    const x = auto.get(a.target) ?? { target: ref(a.target), via: [], current: false };
    if (!x.via.includes(a.via)) x.via.push(a.via);
    x.current ||= held(a, t);
    auto.set(a.target, x);
  }
  return {
    manual,
    auto: [...auto.values()].sort((a, b) => a.target.name.localeCompare(b.target.name)),
  };
}

export function researchRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const change = <T>(params: unknown, fn: (w: WorldDb) => T): T => {
      const { world: id } = WorldParams.parse(params);
      const out = fn(registry.world(id));
      registry.touch(id);
      return out;
    };

    app.get("/api/worlds/:world/entries/:id/research-tags", async (req) => {
      const { world, id } = IdParams.parse(req.params);
      const { t } = z.object({ t: z.coerce.number().int().optional() }).parse(req.query);
      return researchView(registry.world(world), id, t);
    });
    app.post("/api/worlds/:world/research-tags", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.research.create(req.body as never)) }),
    );
    app.put("/api/worlds/:world/research-tags/:id", async (req) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.research.update(id, req.body as never));
      return { id };
    });
    app.delete("/api/worlds/:world/research-tags/:id", async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      change(req.params, (w) => w.research.remove(id));
      return reply.code(204).send();
    });
  };
}
