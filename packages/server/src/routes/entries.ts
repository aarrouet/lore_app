import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { STATUSES } from "@lore/core";
import {
  EntryCreateSchema,
  EntryPatchSchema,
  RelationInputSchema,
  TransitionInputSchema,
} from "../db/input.js";
import type { WorldRegistry } from "../db/registry.js";
import { entryView } from "../wiki/view.js";

const WorldParams = z.object({ world: z.string().min(1) });
const EntryParams = WorldParams.extend({ id: z.string().min(1) });
const RevisionParams = EntryParams.extend({ rev: z.coerce.number().int().positive() });

/** The time cursor, in seconds since the standard epoch (0 = 1 January of year 0). */
const TimeQuery = z.object({ t: z.coerce.number().int().default(0) });

const ListQuery = z.object({
  type: z.string().optional(),
  tag: z.string().optional(),
  status: z.enum(STATUSES).optional(),
  title: z.string().optional(),
  /** Only entries that exist at this moment. */
  at: z.coerce.number().int().optional(),
  /** Blocks held ("a,b" is either; repeat the parameter to need both). */
  block: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) =>
      v === undefined
        ? undefined
        : (Array.isArray(v) ? v : [v]).map((x) => x.split(",").filter(Boolean)).filter((x) => x.length),
    ),
  /** Research filter: entries inside, or tagged with something inside, any one of these. */
  within: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => (v === undefined ? undefined : (Array.isArray(v) ? v : [v]).filter(Boolean))),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** The nested list shows up to this many entries. */
const TREE_LIMIT = 5000;

export function entryRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const world = (params: unknown) => {
      const { world: id } = WorldParams.parse(params);
      return { id, w: registry.world(id) };
    };

    app.get("/api/worlds/:world/entries", async (request) => {
      const { w } = world(request.params);
      const { block, ...q } = ListQuery.parse(request.query);
      return w.listEntries({ ...q, ...(block?.length ? { blocks: block } : {}) });
    });

    // The whole list at once, each entry with its parents, for the nested list.
    app.get("/api/worlds/:world/entries/tree", async (request) => {
      const { w } = world(request.params);
      const { block, limit: _l, offset: _o, ...q } = ListQuery.parse(request.query);
      const { items, total } = w.listEntries({
        ...q,
        ...(block?.length ? { blocks: block } : {}),
        limit: TREE_LIMIT,
        offset: 0,
      });
      const parents = w.parentsOf(
        items.map((e) => e.id),
        q.at,
      );
      const kinds = w.kindPaths(
        items.map((e) => e.id),
        q.at,
      );
      return {
        items: items.map((e) => ({ ...e, parents: parents[e.id] ?? [], kinds: kinds[e.id] ?? [] })),
        total,
      };
    });

    app.get("/api/worlds/:world/entries/:id/linked", async (request) => {
      const { id } = EntryParams.parse(request.params);
      return { items: world(request.params).w.linkedEntries(id) };
    });

    app.get("/api/worlds/:world/counts", async (request) => {
      const { t } = z.object({ t: z.coerce.number().int().optional() }).parse(request.query);
      return world(request.params).w.countByType(t);
    });

    app.get("/api/worlds/:world/counts/profile", async (request) => {
      const { t } = z.object({ t: z.coerce.number().int().optional() }).parse(request.query);
      return world(request.params).w.profileCounts(t);
    });

    app.post("/api/worlds/:world/entries", async (request, reply) => {
      const { id: worldId, w } = world(request.params);
      const id = w.createEntry(EntryCreateSchema.parse(request.body));
      registry.touch(worldId);
      return reply.code(201).send({ id });
    });

    app.get("/api/worlds/:world/entries/:id", async (request) => {
      const { id } = EntryParams.parse(request.params);
      const { w } = world(request.params);
      // The blocks it holds open the fields of its nature and callings in the edit form.
      return { id, ...w.entryState(id), held: [...w.blocks.held(id)] };
    });

    app.get("/api/worlds/:world/entries/:id/view", async (request) => {
      const { id } = EntryParams.parse(request.params);
      const { t, family, depth } = TimeQuery.extend({
        /** For people: derive relatives from the truth, or from what the world believes. */
        family: z.enum(["truth", "public"]).default("truth"),
        /** For people: generations up and down for other relatives. */
        depth: z.coerce.number().int().min(1).max(8).default(3),
      }).parse(request.query);
      return entryView(world(request.params).w, id, t, { family, depth });
    });

    app.patch("/api/worlds/:world/entries/:id", async (request) => {
      const { id } = EntryParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      w.updateEntry(id, EntryPatchSchema.parse(request.body));
      registry.touch(worldId);
      return { id, ...w.entryState(id) };
    });

    app.delete("/api/worlds/:world/entries/:id", async (request, reply) => {
      const { id } = EntryParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      w.deleteEntry(id);
      registry.touch(worldId);
      return reply.code(204).send();
    });

    app.get("/api/worlds/:world/entries/:id/revisions", async (request) => {
      const { id } = EntryParams.parse(request.params);
      return world(request.params).w.revisions(id);
    });

    app.get("/api/worlds/:world/entries/:id/revisions/:rev", async (request) => {
      const { id, rev } = RevisionParams.parse(request.params);
      return world(request.params).w.revision(id, rev);
    });

    app.post("/api/worlds/:world/entries/:id/revisions/:rev/restore", async (request) => {
      const { id, rev } = RevisionParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      w.restoreRevision(id, rev);
      registry.touch(worldId);
      return { id, ...w.entryState(id) };
    });

    app.post("/api/worlds/:world/relations", async (request, reply) => {
      const { id: worldId, w } = world(request.params);
      const id = w.createRelation(RelationInputSchema.parse(request.body));
      registry.touch(worldId);
      return reply.code(201).send({ id });
    });

    app.delete("/api/worlds/:world/relations/:id", async (request, reply) => {
      const { id } = EntryParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      w.deleteRelation(id);
      registry.touch(worldId);
      return reply.code(204).send();
    });

    app.get("/api/worlds/:world/transitions", async (request) => {
      const { entry } = z.object({ entry: z.string().optional() }).parse(request.query);
      return world(request.params).w.transitions(entry);
    });

    /** Add a transition. The entries' dates follow it unless syncDates is false. */
    app.post("/api/worlds/:world/transitions", async (request, reply) => {
      const { id: worldId, w } = world(request.params);
      const result = w.createTransition(TransitionInputSchema.parse(request.body));
      registry.touch(worldId);
      return reply.code(201).send(result);
    });

    app.put("/api/worlds/:world/transitions/:id", async (request) => {
      const { id } = EntryParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      const result = w.updateTransition(id, TransitionInputSchema.parse(request.body));
      registry.touch(worldId);
      return result;
    });

    app.delete("/api/worlds/:world/transitions/:id", async (request, reply) => {
      const { id } = EntryParams.parse(request.params);
      const { id: worldId, w } = world(request.params);
      w.deleteTransition(id);
      registry.touch(worldId);
      return reply.code(204).send();
    });

    app.get("/api/worlds/:world/search", async (request) => {
      const { q, limit, at, types, blocks } = z
        .object({
          q: z.string().default(""),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          /** Only entries that exist at this moment; the answer says how many matches that hid. */
          at: z.coerce.number().int().optional(),
          /** Only entries of these types, sub-types included (comma-separated). */
          types: z.string().optional(),
          /** Only entries holding one of these blocks (comma-separated). */
          blocks: z.string().optional(),
        })
        .parse(request.query);
      const list = (v?: string) => v?.split(",").filter(Boolean);
      return world(request.params).w.searchAt(q, limit, at, {
        ...(list(types) ? { types: list(types)! } : {}),
        ...(list(blocks) ? { blocks: list(blocks)! } : {}),
      });
    });

    app.get("/api/worlds/:world/missing-start", async (request) =>
      world(request.params).w.missingStartDates(),
    );
  };
}
