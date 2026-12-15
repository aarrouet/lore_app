/**
 * Lore consistency checks. They run on fixtures in tests and will later power
 * the app's "consistency checks" panel for any world.
 */
import {
  type WorldIndex,
  checkCoverages,
  checkPicks,
  checkPolities,
  checkTransition,
  containsRange,
  overlaps,
} from "@lore/core";

export interface Issue {
  code: string;
  entry: string;
  message: string;
}

export function checkConsistency(world: WorldIndex): Issue[] {
  const issues: Issue[] = [];
  const add = (code: string, entry: string, message: string) => issues.push({ code, entry, message });

  for (const e of world.all()) {
    if (world.isEvent(e.id) && !e.time) add("event-without-date", e.id, `${e.title} has no date`);
  }

  for (const r of world.data.relations) {
    const from = world.require(r.from);
    const to = world.require(r.to);
    if (!r.valid || r.valid.start === null) continue;
    for (const side of [from, to]) {
      if (side.time && !overlaps(side.time, r.valid.start, r.valid.start + 1)) {
        add(
          "relation-outside-lifespan",
          side.id,
          `${r.kind} ${r.from} -> ${r.to} starts outside the life of ${side.title}`,
        );
      }
    }
  }

  for (const d of world.data.events) {
    const event = world.require(d.entry);
    for (const p of d.parts) {
      if (p.part !== "participant") continue;
      // A participant must exist at some point during the event.
      const who = world.require(p.entry);
      if (
        event.time &&
        who.time &&
        !overlaps(who.time, event.time.start ?? -Infinity, event.time.end ?? Infinity)
      )
        add("participant-not-alive", p.entry, `${who.title} does not exist during ${event.title}`);
    }
    if (!d.parent) continue;
    const child = world.require(d.entry);
    const parent = world.require(d.parent);
    if (child.time && parent.time && !containsRange(parent.time, child.time)) {
      add("sub-event-outside-parent", d.entry, `${child.title} is not within ${parent.title}`);
    }
  }

  for (const p of world.data.placements) {
    const child = world.require(p.entry);
    const parent = world.require(p.parent);
    // Places nest in places; faiths in religions and religions in families.
    const both = (family: string) => world.typeIsA(child.type, family) && world.typeIsA(parent.type, family);
    if (!both("place") && !both("religion")) {
      add(
        "placement-not-place",
        p.entry,
        `${child.title} is placed in ${parent.title}, but both must be places, or both religions`,
      );
    }
  }

  for (const issue of checkPolities(
    world.data.polity,
    (id) => world.get(id),
    (t, a) => world.typeIsA(t, a),
    (m, range) => world.livesThere(m, range),
  ))
    add(`polity-${issue.code}`, issue.polity, issue.message);

  for (const issue of checkPicks(
    world.data.blocks,
    (id) => world.get(id),
    (t, a) => world.typeIsA(t, a),
    (entry, types, range) => world.coversPlaceType(entry, types, range),
  ))
    add(`block-${issue.code}`, issue.entry, issue.message);

  for (const t of world.data.transitions) {
    for (const issue of checkTransition(
      t,
      (id) => world.get(id),
      (id) => world.get(id)?.title ?? id,
    ))
      add(`transition-${issue.code}`, issue.entry ?? t.before[0]?.entry ?? t.id, `${t.id}: ${issue.message}`);
  }
  // An entry can end through at most one transition and begin from at most one.
  for (const e of world.all()) {
    const roles = world.transitionsOf(e.id).map((x) => x.role);
    if (roles.filter((r) => r === "origin").length > 1)
      add("transition-two-origins", e.id, `${e.title} begins from two transitions`);
    if (roles.filter((r) => r === "fate").length > 1)
      add("transition-two-fates", e.id, `${e.title} ends in two transitions`);
  }

  for (const issue of checkCoverages(
    world.data.territory,
    (id) => world.get(id),
    (type, anc, id) => {
      const e = id ? world.get(id) : undefined;
      return e ? world.isOfType(e, anc) : world.typeIsA(type, anc);
    },
  ))
    add(`coverage-${issue.code}`, issue.place, issue.message);

  return issues;
}
