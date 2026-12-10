import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEarth } from "@lore/fixtures";
import { buildApp } from "./app.js";

const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const worldsDir = process.env.LORE_WORLDS_DIR ?? join(repoRoot, "worlds");
const port = Number(process.env.PORT ?? 3001);

const app = buildApp({ worldsDir, logger: true });

// First start: create the Earth sample world so there is something to explore.
if (app.registry.list().length === 0 && process.env.LORE_SEED_EARTH !== "0") {
  app.registry.create(loadEarth().data, "Earth (test world)");
}

app.listen({ port, host: "127.0.0.1" }).catch((err: unknown) => {
  app.log.error(err);
  process.exit(1);
});
