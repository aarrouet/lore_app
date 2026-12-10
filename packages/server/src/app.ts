import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import { WorldIndex, formatSpan, fromCalendarDate } from "@lore/core";
import { loadEarth } from "@lore/fixtures";

export const VERSION = "0.1.0";

export function buildApp(options: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });

  app.get("/api/health", async () => ({ status: "ok", version: VERSION }));

  // Development preview of the Earth test world until the real API lands (phase 3).
  const earth = loadEarth();
  const index = new WorldIndex(earth.data);
  const standard = earth.calendars.get(earth.dateContext.defaultCalendarId)!;
  const PreviewQuery = z.object({ year: z.coerce.number().int().min(-10_000).max(10_000).default(1500) });

  app.get("/api/dev/earth", async (request, reply) => {
    const parsed = PreviewQuery.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "year must be a whole number" });
    const { year } = parsed.data;
    const t = fromCalendarDate({ year }, standard);
    const centuryEnd = fromCalendarDate({ year: year + 100 }, standard);
    const alive = index
      .filter({ and: [{ type: ["character"] }, { existsAt: "$t" }] }, t)
      .map((e) => ({ id: e.id, name: index.nameAt(e.id, t) }));
    const states = index
      .filter({ and: [{ type: ["state"] }, { existsAt: "$t" }] }, t)
      .map((e) => ({ id: e.id, name: index.nameAt(e.id, t) }));
    const events = index.eventsInScope({ from: t, to: centuryEnd }).events.map((e) => ({
      id: e.id,
      title: e.title,
      date: e.timeStart ? formatSpan(e.timeStart, earth, { yearStyle: "bc-ad" }) : null,
      importance: e.importance,
    }));
    return { world: earth.data.name, year, entries: earth.data.entries.length, alive, states, events };
  });

  return app;
}
