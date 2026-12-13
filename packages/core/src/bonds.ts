/**
 * Reading a bond at a date, listing its changes over time, checking it for likely mistakes,
 * and turning the old generic person-to-person relations into the people model.
 */
import type { DateSpan, RangeSpans } from "./dates.js";
import {
  type Attitude,
  type Bond,
  type BondPhase,
  type Parentage,
  type Partnership,
  type PeopleData,
  type RoleLink,
  type UnnamedParent,
  phaseAt,
  sortPhases,
} from "./people.js";
import { type TimeRange, isValidAt } from "./time.js";
import type { Relation } from "./world.js";

export type Direction = "ab" | "ba";

export interface BondState {
  attitude: Record<Direction, Attitude | null>;
  sentiments: Record<Direction, string[]>;
  /** The informal phase in force, if it has labels. */
  informal: { labels: string[]; holder: "both" | "a" | "b" } | null;
  /** Informal labels that held earlier and no longer do: "former lover". */
  former: string[];
  /** Living together at t. */
  cohabiting: boolean;
}

const layer = (bond: Bond, l: BondPhase["layer"], dir: BondPhase["dir"]) =>
  bond.phases.filter((p) => p.layer === l && p.dir === dir);

/** When the people of a bond both live: feelings and informal links stop with the first death. */
export function bondLife(a: TimeRange | undefined, b: TimeRange | undefined): TimeRange {
  const starts = [a?.start, b?.start].filter((x): x is number => x != null);
  const ends = [a?.end, b?.end].filter((x): x is number => x != null);
  return {
    start: starts.length ? Math.max(...starts) : null,
    end: ends.length ? Math.min(...ends) : null,
  };
}

export function bondStateAt(bond: Bond, t: number, life?: TimeRange): BondState {
  const alive = !life || isValidAt(life, t);
  const att = (dir: Direction) =>
    alive ? (phaseAt(layer(bond, "attitude", dir), t)?.attitude ?? null) : null;
  const sent = (dir: Direction) => (alive ? (phaseAt(layer(bond, "sentiment", dir), t)?.labels ?? []) : []);
  const informalPhases = layer(bond, "informal", "both");
  const now = alive ? phaseAt(informalPhases, t) : undefined;
  const labels = now?.labels ?? [];
  const earlier = new Set<string>();
  for (const p of sortPhases(informalPhases)) {
    if (p.at !== null && p.at > t) break;
    if (p === now) break;
    for (const l of p.labels ?? []) earlier.add(l);
  }
  return {
    attitude: { ab: att("ab"), ba: att("ba") },
    sentiments: { ab: sent("ab"), ba: sent("ba") },
    informal: labels.length ? { labels, holder: now?.holder ?? "both" } : null,
    former: [...earlier].filter((l) => !labels.includes(l)),
    cohabiting: bond.cohabitations.some((c) => isValidAt(c.valid, t)),
  };
}

export interface Moment {
  at: number | null;
  span: DateSpan | null;
  layer: BondPhase["layer"] | "cohabitation";
  dir: BondPhase["dir"];
  phase?: BondPhase;
  /** For living together: true when it starts, false when it ends. */
  starts?: boolean;
  place?: string;
}

/** Every change on a bond, oldest first. Phases "from the start" come first. */
export function bondTimeline(bond: Bond): Moment[] {
  const out: Moment[] = bond.phases.map((p) => ({
    at: p.at,
    span: p.span,
    layer: p.layer,
    dir: p.dir,
    phase: p,
  }));
  for (const c of bond.cohabitations) {
    out.push({
      at: c.valid?.start ?? null,
      span: c.spans?.start ?? null,
      layer: "cohabitation",
      dir: "both",
      starts: true,
      ...(c.place ? { place: c.place } : {}),
    });
    if (c.valid?.end != null)
      out.push({
        at: c.valid.end,
        span: c.spans?.end ?? null,
        layer: "cohabitation",
        dir: "both",
        starts: false,
      });
  }
  return sortPhases(out);
}

export interface Warning {
  /** Stable key, so a warning can be dismissed. */
  key: string;
  message: string;
}

/**
 * Likely mistakes on a bond, checked at every date where something changes. They never block a
 * save, and each can be dismissed.
 */
export function bondWarnings(bond: Bond, life: TimeRange, names: { a: string; b: string }): Warning[] {
  const out: Warning[] = [];
  const times = [...new Set(bond.phases.map((p) => p.at ?? life.start ?? 0))];
  for (const t of times) {
    const s = bondStateAt(bond, t);
    if (s.informal?.labels.includes("lover") && s.attitude.ab === -2 && s.attitude.ba === -2) {
      out.push({
        key: `lovers-hostile:${bond.id}`,
        message: `${names.a} and ${names.b} are lovers while both feel extremely negative about each other.`,
      });
      break;
    }
  }
  for (const dir of ["ab", "ba"] as const) {
    const [from, to] = dir === "ab" ? [names.a, names.b] : [names.b, names.a];
    for (const p of layer(bond, "sentiment", dir)) {
      const l = p.labels ?? [];
      if (l.includes("in love with") && l.includes("hates") && !p.note?.trim()) {
        out.push({
          key: `love-hate:${bond.id}:${dir}`,
          message: `${from} is both in love with and hates ${to} at once. Add a note if that is intended.`,
        });
        break;
      }
    }
  }
  if (life.end !== null) {
    for (const c of bond.cohabitations) {
      if (c.valid?.end == null || c.valid.end > life.end) {
        out.push({
          key: `cohabit-after-death:${bond.id}`,
          message: `${names.a} and ${names.b} live together after one of them died. Give the living-together period an end date.`,
        });
        break;
      }
    }
  }
  return out;
}

/* ------------------------ old relations -> people ----------------------- */

interface Interval {
  label: string;
  valid?: TimeRange;
  spans?: RangeSpans;
  note?: string;
}

/**
 * Turn old person-to-person relations (parent of, sibling of, spouse of, lover of, friend of,
 * rival of, enemy of, mentor of) into parentages, partnerships, bond phases and role links.
 * Other relations come back unchanged in `kept`.
 */
export function convertPersonRelations(
  relations: readonly Relation[],
  isPerson: (id: string) => boolean,
  newId: () => string,
  existing: PeopleData,
): { kept: Relation[]; people: PeopleData } {
  const people: PeopleData = {
    ...existing,
    unnamedParents: [...existing.unnamedParents],
    parentages: [...existing.parentages],
    partnerships: [...existing.partnerships],
    bonds: existing.bonds.map((b) => ({ ...b, phases: [...b.phases] })),
    roles: [...existing.roles],
  };
  const kept: Relation[] = [];
  const informal = new Map<string, { a: string; b: string; items: Interval[] }>();
  const siblingPairs: [string, string][] = [];
  const dated = (r: Relation) => ({
    ...(r.valid ? { valid: r.valid } : {}),
    ...(r.spans ? { spans: r.spans } : {}),
  });
  for (const r of relations) {
    if (!isPerson(r.from) || !isPerson(r.to) || r.from === r.to) {
      kept.push(r);
      continue;
    }
    const note = r.note ? { note: r.note } : {};
    switch (r.kind) {
      case "parent_of": {
        const adoptive = /adopt/i.test(r.role ?? "");
        const natural = /natural|illegitim|bastard/i.test(r.role ?? "");
        const p: Parentage = {
          id: newId(),
          child: r.to,
          parent: r.from,
          kind: adoptive ? "adoptive" : "biological",
          legitimacy: natural ? [{ at: null, span: null, value: "illegitimate" }] : [],
          knowledge: "known",
          ...note,
          ...(adoptive ? dated(r) : {}),
        };
        people.parentages.push(p);
        break;
      }
      case "sibling_of":
        siblingPairs.push([r.from, r.to]);
        break;
      case "spouse_of": {
        const p: Partnership = {
          id: newId(),
          a: r.from,
          b: r.to,
          forms: [{ at: null, span: null, value: "married" }],
          recognisedBy: "both",
          knowledge: "known",
          ...note,
          ...dated(r),
        };
        people.partnerships.push(p);
        break;
      }
      case "mentor_of": {
        const role: RoleLink = {
          id: newId(),
          kind: "mentor",
          holder: r.from,
          other: r.to,
          ...note,
          ...dated(r),
        };
        people.roles.push(role);
        break;
      }
      case "lover_of":
      case "friend_of":
      case "rival_of":
      case "enemy_of": {
        const [a, b] = r.from < r.to ? [r.from, r.to] : [r.to, r.from];
        const key = `${a}|${b}`;
        const entry = informal.get(key) ?? { a, b, items: [] };
        entry.items.push({ label: r.kind.replace("_of", ""), ...dated(r), ...note });
        informal.set(key, entry);
        break;
      }
      default:
        kept.push(r);
    }
  }
  for (const { a, b, items } of informal.values()) {
    let bond = people.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (!bond) {
      bond = { id: newId(), a, b, phases: [], cohabitations: [] };
      people.bonds.push(bond);
    }
    bond.phases.push(...informalPhases(items));
  }
  for (const [x, y] of siblingPairs) addSiblings(people, x, y, newId);
  return { kept, people };
}

/** Overlapping labelled intervals as one line of phases, each holding the labels in force. */
export function informalPhases(items: readonly Interval[]): BondPhase[] {
  type Edge = { at: number | null; span: DateSpan | null };
  const edges: Edge[] = [];
  for (const i of items) {
    edges.push({ at: i.valid?.start ?? null, span: i.spans?.start ?? null });
    if (i.valid?.end != null) {
      const span = i.spans?.end ?? null;
      edges.push({ at: span ? span.start : i.valid.end, span });
    }
  }
  const sorted = sortPhases(edges).filter((e, idx, all) => idx === 0 || e.at !== all[idx - 1]?.at);
  const active = (at: number | null) =>
    items
      .filter((i) => {
        const s = i.valid?.start ?? null;
        const endSpan = i.spans?.end;
        const e = i.valid?.end == null ? null : endSpan ? endSpan.start : i.valid.end;
        const afterStart = s === null || (at !== null && s <= at);
        const beforeEnd = e === null || at === null || at < e;
        return afterStart && beforeEnd;
      })
      .map((i) => i.label);
  const out: BondPhase[] = [];
  let prev = "";
  for (const e of sorted) {
    const labels = [...new Set(active(e.at))];
    const key = labels.join(",");
    if (key === prev && out.length) continue;
    prev = key;
    const notes = items.filter((i) => (i.valid?.start ?? null) === e.at && i.note).map((i) => i.note);
    out.push({
      layer: "informal",
      dir: "both",
      at: e.at,
      span: e.span,
      labels,
      holder: "both",
      ...(notes.length ? { note: notes.join(" ") } : {}),
    });
  }
  return out;
}

/** Make two people siblings: give them a shared unnamed parent unless they already share one. */
export function addSiblings(people: PeopleData, x: string, y: string, newId: () => string): void {
  const parentsOf = (c: string) => people.parentages.filter((p) => p.child === c && p.kind === "biological");
  const key = (p: Parentage) => p.parent ?? `?${p.unnamed}`;
  const px = parentsOf(x);
  const py = parentsOf(y);
  if (px.some((p) => py.some((q) => key(p) === key(q)))) return;
  const shared = px.find((p) => p.unnamed) ?? py.find((p) => p.unnamed);
  let unnamedId = shared?.unnamed;
  if (!unnamedId) {
    const u: UnnamedParent = { id: newId(), label: "Unknown parent" };
    people.unnamedParents.push(u);
    unnamedId = u.id;
  }
  for (const c of [x, y]) {
    if (parentsOf(c).some((p) => p.unnamed === unnamedId)) continue;
    people.parentages.push({
      id: newId(),
      child: c,
      unnamed: unnamedId,
      kind: "biological",
      legitimacy: [],
      knowledge: "known",
    });
  }
}
