import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { WorldDataSchema } from "@lore/core";
import { loadEarth } from "@lore/fixtures";
import { type WorldRegistry, blankWorld } from "../db/registry.js";
import { InputError } from "../errors.js";

export const EXPORT_FORMAT = "lore-world";
export const EXPORT_VERSION = 1;

const CreateWorld = z
  .object({
    name: z.string().trim().min(1).max(200),
    template: z.enum(["blank", "earth"]).default("blank"),
    /** For the Earth template: the last detail level to include. */
    level: z.string().optional(),
  })
  .strict();

const ImportWorld = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  name: z.string().trim().min(1).max(200).optional(),
  data: WorldDataSchema,
});

const IdParams = z.object({ id: z.string().min(1) });

export function worldRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    app.get("/api/worlds", async () => registry.list());

    app.post("/api/worlds", async (request, reply) => {
      const body = CreateWorld.parse(request.body);
      let data;
      if (body.template === "earth") {
        try {
          data = loadEarth(body.level ? { upTo: body.level } : {}).data;
        } catch (err) {
          throw new InputError((err as Error).message);
        }
      } else data = blankWorld(body.name);
      return reply.code(201).send(registry.create(data, body.name));
    });

    app.post("/api/worlds/import", async (request, reply) => {
      const body = ImportWorld.parse(request.body);
      return reply.code(201).send(registry.create(body.data, body.name ?? body.data.name));
    });

    app.get("/api/worlds/:id", async (request) => {
      const { id } = IdParams.parse(request.params);
      const w = registry.world(id);
      return {
        ...registry.info(id),
        calendars: w.calendars(),
        standardCalendarId: w.dateContext().defaultCalendarId,
        types: w.types(),
        fields: w.fieldDefs(),
        relationKinds: w.relationKinds(),
        counts: w.countByType(),
        span: w.timeSpan(),
        missingStart: w.missingStartDates().length,
        tags: w.tags(),
        /** Sentiment labels this world added to the default ones. */
        sentimentLabels: w.people.customSentiments(),
        /** Territory layers: political control, culture, religion... */
        layers: w.territory.layers(),
      };
    });

    app.patch("/api/worlds/:id", async (request) => {
      const { id } = IdParams.parse(request.params);
      const { name } = z
        .object({ name: z.string().trim().min(1).max(200) })
        .strict()
        .parse(request.body);
      return registry.rename(id, name);
    });

    app.post("/api/worlds/:id/duplicate", async (request, reply) => {
      const { id } = IdParams.parse(request.params);
      const { name } = z
        .object({ name: z.string().trim().min(1).max(200).optional() })
        .strict()
        .parse(request.body ?? {});
      return reply.code(201).send(registry.duplicate(id, name));
    });

    app.delete("/api/worlds/:id", async (request, reply) => {
      const { id } = IdParams.parse(request.params);
      registry.delete(id);
      return reply.code(204).send();
    });

    app.get("/api/worlds/:id/export", async (request, reply) => {
      const { id } = IdParams.parse(request.params);
      const info = registry.info(id);
      const file = `${info.name.replace(/[^\p{L}\p{N}-]+/gu, "_")}.lore.json`;
      reply.header("Content-Disposition", `attachment; filename="${encodeURIComponent(file)}"`);
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        data: registry.world(id).exportData(),
      };
    });

    app.put("/api/worlds/:id/calendars/:calendarId", async (request) => {
      const { id, calendarId } = z.object({ id: z.string(), calendarId: z.string() }).parse(request.params);
      const body = z
        .object({
          definition: z.unknown(),
          mode: z.enum(["keep-moments", "keep-labels"]).default("keep-labels"),
        })
        .strict()
        .parse(request.body);
      const def = body.definition as { id?: unknown };
      if (!def || typeof def !== "object" || def.id !== calendarId)
        throw new InputError("The calendar id must match the URL");
      const result = registry.world(id).saveCalendar(body.definition, body.mode);
      registry.touch(id);
      return { ...result, calendars: registry.world(id).calendars() };
    });
  };
}
