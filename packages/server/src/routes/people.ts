/** Family, partners, bonds and roles between people. */
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { DEFAULT_SENTIMENTS } from "@lore/core";
import {
  BondInputSchema,
  ParentageInputSchema,
  PartnershipInputSchema,
  RelativeInputSchema,
  RoleInputSchema,
} from "../db/people-input.js";
import type { WorldRegistry } from "../db/registry.js";
import { createRelative, previewRelative } from "../db/relatives.js";
import { InputError } from "../errors.js";

const WorldParams = z.object({ world: z.string().min(1) });
const IdParams = WorldParams.extend({ id: z.string().min(1) });

export function peopleRoutes(registry: WorldRegistry): FastifyPluginAsync {
  return async (app) => {
    const world = (params: unknown) => {
      const { world: id } = WorldParams.parse(params);
      return { worldId: id, w: registry.world(id) };
    };
    /** Run a change and mark the world as edited. */
    const change = <T>(params: unknown, fn: (w: ReturnType<WorldRegistry["world"]>) => T): T => {
      const { worldId, w } = world(params);
      const out = fn(w);
      registry.touch(worldId);
      return out;
    };
    const idOf = (params: unknown) => IdParams.parse(params).id;

    /* ---------------------------- parentages --------------------------- */
    app.post("/api/worlds/:world/parentages", async (req, reply) =>
      reply.code(201).send({
        id: change(req.params, (w) => w.people.createParentage(ParentageInputSchema.parse(req.body))),
      }),
    );
    app.put("/api/worlds/:world/parentages/:id", async (req) => {
      change(req.params, (w) =>
        w.people.updateParentage(idOf(req.params), ParentageInputSchema.parse(req.body)),
      );
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/parentages/:id", async (req, reply) => {
      change(req.params, (w) => w.people.deleteParentage(idOf(req.params)));
      return reply.code(204).send();
    });

    /* ------------------------- unnamed parents ------------------------- */
    app.post("/api/worlds/:world/unnamed-parents", async (req, reply) =>
      reply.code(201).send({ id: change(req.params, (w) => w.people.createUnnamed(req.body)) }),
    );
    app.put("/api/worlds/:world/unnamed-parents/:id", async (req) => {
      change(req.params, (w) => w.people.updateUnnamed(idOf(req.params), req.body));
      return { id: idOf(req.params) };
    });
    /** The unnamed parent is a real person after all: move its links to them. */
    app.post("/api/worlds/:world/unnamed-parents/:id/resolve", async (req) => {
      const { person } = z
        .object({ person: z.string().min(1) })
        .strict()
        .parse(req.body);
      change(req.params, (w) => w.people.resolveUnnamed(idOf(req.params), person));
      return { id: person };
    });
    app.delete("/api/worlds/:world/unnamed-parents/:id", async (req, reply) => {
      change(req.params, (w) => w.people.deleteUnnamed(idOf(req.params)));
      return reply.code(204).send();
    });

    /* ---------------------------- partnerships ------------------------- */
    app.post("/api/worlds/:world/partnerships", async (req, reply) =>
      reply.code(201).send({
        id: change(req.params, (w) => w.people.createPartnership(PartnershipInputSchema.parse(req.body))),
      }),
    );
    app.put("/api/worlds/:world/partnerships/:id", async (req) => {
      change(req.params, (w) =>
        w.people.updatePartnership(idOf(req.params), PartnershipInputSchema.parse(req.body)),
      );
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/partnerships/:id", async (req, reply) => {
      change(req.params, (w) => w.people.deletePartnership(idOf(req.params)));
      return reply.code(204).send();
    });

    /* ------------------------------- bonds ----------------------------- */
    /** Create or replace the bond between two people (one bond per pair). */
    app.put("/api/worlds/:world/bonds", async (req) => ({
      id: change(req.params, (w) => w.people.saveBond(BondInputSchema.parse(req.body))),
    }));
    app.delete("/api/worlds/:world/bonds/:id", async (req, reply) => {
      change(req.params, (w) => w.people.deleteBond(idOf(req.params)));
      return reply.code(204).send();
    });

    /* ------------------------------- roles ----------------------------- */
    app.post("/api/worlds/:world/roles", async (req, reply) =>
      reply
        .code(201)
        .send({ id: change(req.params, (w) => w.people.createRole(RoleInputSchema.parse(req.body))) }),
    );
    app.put("/api/worlds/:world/roles/:id", async (req) => {
      change(req.params, (w) => w.people.updateRole(idOf(req.params), RoleInputSchema.parse(req.body)));
      return { id: idOf(req.params) };
    });
    app.delete("/api/worlds/:world/roles/:id", async (req, reply) => {
      change(req.params, (w) => w.people.deleteRole(idOf(req.params)));
      return reply.code(204).send();
    });

    /* ------------------------- on a person's page ---------------------- */
    /** Two people are siblings, parents unknown: they get a shared unnamed parent. */
    app.post("/api/worlds/:world/people/:id/siblings", async (req, reply) => {
      const { other } = z
        .object({ other: z.string().min(1) })
        .strict()
        .parse(req.body);
      change(req.params, (w) => w.people.addSiblings(idOf(req.params), other));
      return reply.code(201).send({ id: other });
    });
    app.put("/api/worlds/:world/people/:id/hidden/:other", async (req) => {
      const { other } = IdParams.extend({ other: z.string().min(1) }).parse(req.params);
      const { hidden } = z.object({ hidden: z.boolean() }).strict().parse(req.body);
      change(req.params, (w) => w.people.setHidden(idOf(req.params), other, hidden));
      return { hidden };
    });
    app.put("/api/worlds/:world/entries/:id/dismissed", async (req) => {
      const { key, dismissed } = z
        .object({ key: z.string().min(1).max(300), dismissed: z.boolean().default(true) })
        .strict()
        .parse(req.body);
      change(req.params, (w) => w.people.setDismissed(idOf(req.params), key, dismissed));
      return { key, dismissed };
    });
    /**
     * Accept or reject a living-together or neighbour suggestion. Accepting living together adds
     * the period to the two people's bond.
     */
    app.put("/api/worlds/:world/people/:id/suggestions", async (req) => {
      const body = z
        .object({
          other: z.string().min(1),
          kind: z.enum(["cohabitation", "neighbour"]),
          choice: z.enum(["accepted", "rejected"]).nullable(),
          place: z.string().min(1).optional(),
          time: z.string().max(200).optional(),
        })
        .strict()
        .parse(req.body);
      const id = idOf(req.params);
      change(req.params, (w) =>
        w.db.transaction(() => {
          w.people.setSuggestionChoice(id, body.other, body.kind, body.choice);
          if (body.kind === "cohabitation" && body.choice === "accepted") {
            const bond = w.people.bondOf(id, body.other);
            const input = bond
              ? w.people.bondInput(bond, id)
              : { a: id, b: body.other, phases: [], cohabitations: [] };
            w.people.saveBond({
              ...input,
              cohabitations: [
                ...(input.cohabitations ?? []),
                { ...(body.time ? { time: body.time } : {}), ...(body.place ? { place: body.place } : {}) },
              ],
            });
          }
        })(),
      );
      return { ok: true };
    });

    /** What a new parent, child or sibling could copy, and what would not fit their life. */
    app.post("/api/worlds/:world/people/:id/relatives/preview", async (req) => {
      const { birth } = z
        .object({ birth: z.string().trim().min(1).max(200) })
        .passthrough()
        .parse(req.body);
      return previewRelative(world(req.params).w, idOf(req.params), birth);
    });
    app.post("/api/worlds/:world/people/:id/relatives", async (req, reply) =>
      reply.code(201).send({
        id: change(req.params, (w) =>
          createRelative(w, idOf(req.params), RelativeInputSchema.parse(req.body)),
        ),
      }),
    );

    /* ---------------------------- sentiments --------------------------- */
    app.get("/api/worlds/:world/sentiments", async (req) => ({
      groups: DEFAULT_SENTIMENTS,
      custom: world(req.params).w.people.customSentiments(),
    }));
    app.put("/api/worlds/:world/sentiments", async (req) => {
      const { labels } = z
        .object({ labels: z.array(z.string().trim().min(1).max(80)).max(200) })
        .strict()
        .parse(req.body);
      if (labels.some((l) => l.includes(",")))
        throw new InputError("A sentiment label cannot contain a comma");
      return { custom: change(req.params, (w) => w.people.setCustomSentiments(labels)) };
    });
  };
}
