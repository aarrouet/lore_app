import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { WorldRegistry } from "./db/registry.js";
import { InputError, NotFoundError } from "./errors.js";
import { entryRoutes } from "./routes/entries.js";
import { peopleRoutes } from "./routes/people.js";
import { territoryRoutes } from "./routes/territory.js";
import { polityRoutes } from "./routes/polity.js";
import { researchRoutes } from "./routes/research.js";
import { eventRoutes } from "./routes/events.js";
import { blockRoutes } from "./routes/blocks.js";
import { worldRoutes } from "./routes/worlds.js";

export const VERSION = "0.2.0";

export interface AppOptions {
  /** Folder holding app.db and one folder per world. */
  worldsDir: string;
  logger?: boolean;
}

export function buildApp(options: AppOptions): FastifyInstance & { registry: WorldRegistry } {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 100 * 1024 * 1024 });
  const registry = new WorldRegistry(options.worldsDir);

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
      return reply.code(400).send({ error: `${where}${issue?.message ?? "invalid input"}` });
    }
    if (err instanceof InputError) return reply.code(400).send({ error: err.message });
    if (err instanceof NotFoundError) return reply.code(404).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error(err);
    return reply.code(500).send({ error: "Something went wrong on the server" });
  });

  app.get("/api/health", async () => ({ status: "ok", version: VERSION }));
  app.register(worldRoutes(registry));
  app.register(entryRoutes(registry));
  app.register(peopleRoutes(registry));
  app.register(territoryRoutes(registry));
  app.register(polityRoutes(registry));
  app.register(blockRoutes(registry));
  app.register(researchRoutes(registry));
  app.register(eventRoutes(registry));
  app.addHook("onClose", async () => registry.close());

  return Object.assign(app, { registry });
}
