/**
 * Relatives worked out from parentages and partnerships: siblings, grandparents, cousins,
 * in-laws and step-relatives. Nothing here is stored; every answer carries the people it
 * goes through, so a page can say why ("cousin through Ilsa and Tomas").
 *
 * Nodes are person ids, or "unnamed:<id>" for an unnamed parent placeholder, which has no page
 * but lets two half-brothers share a father nobody has named.
 */
import {
  BIRTH_PARENT_KINDS,
  type FamilyView,
  type Gender,
  KIN_PARENT_KINDS,
  type Parentage,
  type Partnership,
  type UnnamedParent,
  countsIn,
  gendered,
  kinWord,
  ordinal,
} from "./people.js";
import { type TimeRange, isValidAt } from "./time.js";

export const UNNAMED_PREFIX = "unnamed:";
export const isUnnamed = (node: string) => node.startsWith(UNNAMED_PREFIX);
export const parentNode = (p: Parentage) => p.parent ?? `${UNNAMED_PREFIX}${p.unnamed}`;

export interface FamilyInput {
  parentages: readonly Parentage[];
  partnerships: readonly Partnership[];
  unnamed: readonly UnnamedParent[];
  /** Lifespan of a person; undefined for unknown people. */
  life: (id: string) => TimeRange | undefined;
  /** Gender of a person at a moment (the gender field changes over time). */
  genderAt: (id: string, t: number) => Gender | undefined;
}

export type LinkState = "current" | "former" | "future";
export function stateAt(range: TimeRange | null, t: number): LinkState {
  if (!range || isValidAt(range, t)) return "current";
  if (range.start !== null && t < range.start) return "future";
  return "former";
}

export type SiblingKind = "full" | "half" | "adoptive" | "foster" | "step";
export interface Relative {
  other: string;
  /** "half-brother (paternal)", "second cousin once removed", "mother-in-law"... */
  word: string;
  group: "sibling" | "kin" | "in-law" | "step";
  /** People the link goes through, nearest to this person first. */
  via: string[];
  /** When it holds; null when it is permanent (blood and adoption). */
  range: TimeRange | null;
  siblingKind?: SiblingKind;
  /** Same birth date and a shared birth parent. */
  twin?: boolean;
  /** Generations up to the common ancestor and down from it. */
  up?: number;
  down?: number;
}

export interface PartnershipRange {
  range: TimeRange;
  /** It ended because a partner died; that partner's id. */
  endedByDeathOf: string | null;
}

export class FamilyTree {
  private readonly byChild = new Map<string, Parentage[]>();
  private readonly byParent = new Map<string, Parentage[]>();
  private readonly partnersOf = new Map<string, Partnership[]>();
  private readonly unnamed = new Map<string, UnnamedParent>();

  constructor(
    private readonly input: FamilyInput,
    readonly view: FamilyView = "truth",
  ) {
    for (const u of input.unnamed) this.unnamed.set(`${UNNAMED_PREFIX}${u.id}`, u);
    for (const p of input.parentages) {
      if (!countsIn(view, p.knowledge)) continue;
      push(this.byChild, p.child, p);
      push(this.byParent, parentNode(p), p);
    }
    for (const p of input.partnerships) {
      if (!countsIn(view, p.knowledge)) continue;
      push(this.partnersOf, p.a, p);
      push(this.partnersOf, p.b, p);
    }
  }

  genderAt(node: string, t: number): Gender | undefined {
    return isUnnamed(node) ? this.unnamed.get(node)?.gender : this.input.genderAt(node, t);
  }

  life(node: string): TimeRange | undefined {
    return isUnnamed(node) ? undefined : this.input.life(node);
  }

  /** Parent links of a child, every kind, that count in this view. */
  parentsOf(child: string): Parentage[] {
    return this.byChild.get(child) ?? [];
  }

  childrenOf(node: string): Parentage[] {
    return this.byParent.get(node) ?? [];
  }

  partnershipsOf(id: string): Partnership[] {
    return this.partnersOf.get(id) ?? [];
  }

  /**
   * When a partnership holds: from its typed start (or when both partners live), to its typed
   * end or the first partner's death, whichever comes first.
   */
  partnershipRange(p: Partnership): PartnershipRange {
    const la = this.life(p.a);
    const lb = this.life(p.b);
    const births = [la?.start, lb?.start].filter((x): x is number => x != null);
    const start = p.valid?.start ?? (births.length ? Math.max(...births) : null);
    const typedEnd = p.valid?.end ?? null;
    let deathEnd: number | null = null;
    let who: string | null = null;
    for (const [id, life] of [
      [p.a, la],
      [p.b, lb],
    ] as const) {
      if (life?.end != null && (deathEnd === null || life.end < deathEnd)) {
        deathEnd = life.end;
        who = id;
      }
    }
    const deathFirst = deathEnd !== null && (typedEnd === null || deathEnd <= typedEnd);
    const end = deathFirst ? deathEnd : typedEnd;
    const byDeath = (p.endReason === "death" || (!p.endReason && deathFirst)) && who !== null ? who : null;
    return { range: { start, end }, endedByDeathOf: byDeath };
  }

  /** The other partner of a partnership. */
  static partnerOf(p: Partnership, id: string): string {
    return p.a === id ? p.b : p.a;
  }

  private parentNodes(child: string, kinds: readonly string[]): string[] {
    return [
      ...new Set(
        this.parentsOf(child)
          .filter((p) => kinds.includes(p.kind))
          .map(parentNode),
      ),
    ];
  }

  /** Siblings through shared parents, and step-siblings through partners of parents. */
  siblings(x: string): Relative[] {
    const out = new Map<string, Relative>();
    const bioX = this.parentNodes(x, BIRTH_PARENT_KINDS);
    const shared = new Map<string, Parentage[]>();
    for (const mine of this.parentsOf(x)) {
      for (const theirs of this.childrenOf(parentNode(mine))) {
        if (theirs.child === x) continue;
        push(shared, theirs.child, theirs);
        push(shared, theirs.child, mine);
      }
    }
    for (const [y, links] of shared) {
      const bioY = this.parentNodes(y, BIRTH_PARENT_KINDS);
      const common = bioX.filter((n) => bioY.includes(n));
      const parents = [...new Set(links.map(parentNode))];
      let kind: SiblingKind;
      let side = "";
      if (common.length > 0) {
        const full = common.length >= 2 && common.length === bioX.length && common.length === bioY.length;
        kind = full ? "full" : "half";
        if (!full && common.length === 1) {
          const g = this.genderAt(common[0] as string, this.life(y)?.start ?? 0);
          side = g === "Male" ? " (paternal)" : g === "Female" ? " (maternal)" : "";
        }
      } else if (links.some((l) => l.kind === "adoptive")) kind = "adoptive";
      else kind = "foster";
      const ly = this.life(y);
      const lx = this.life(x);
      const twin = common.length > 0 && lx?.start != null && ly?.start != null && lx.start === ly.start;
      const g = this.genderAt(y, ly?.start ?? 0);
      const base = gendered(["brother", "sister", "sibling"], g);
      const word = kind === "full" ? (twin ? `twin ${base}` : base) : `${kind}-${base}${side}`;
      out.set(y, {
        other: y,
        word,
        group: "sibling",
        via: common.length ? common : parents,
        range: null,
        siblingKind: kind,
        twin,
      });
    }
    for (const step of this.stepRelatives(x)) {
      if (step.siblingKind === "step" && !out.has(step.other)) out.set(step.other, step);
    }
    return [...out.values()].sort((a, b) => this.birth(a.other) - this.birth(b.other));
  }

  private birth(node: string): number {
    return this.life(node)?.start ?? Number.POSITIVE_INFINITY;
  }

  /**
   * Blood and adoptive relatives beyond parents, children and siblings, up to `depth`
   * generations up and down from the common ancestor (3: great-grandparents, second cousins).
   */
  kin(x: string, depth = 3): Relative[] {
    const ups = new Map<string, string[]>([[x, []]]);
    let frontier = [x];
    for (let level = 1; level <= depth; level++) {
      const next: string[] = [];
      for (const n of frontier) {
        if (isUnnamed(n)) continue;
        for (const p of this.parentNodes(n, KIN_PARENT_KINDS)) {
          if (ups.has(p)) continue;
          ups.set(p, [...(ups.get(n) as string[]), p]);
          next.push(p);
        }
      }
      frontier = next;
    }
    const best = new Map<string, { u: number; d: number; via: string[] }>();
    for (const [ancestor, upPath] of ups) {
      const u = upPath.length;
      let level: { node: string; path: string[] }[] = [{ node: ancestor, path: [] }];
      const seen = new Set<string>([ancestor]);
      for (let d = 0; d <= depth; d++) {
        for (const { node, path } of level) {
          if (node === x || isUnnamed(node)) continue;
          const via = [...upPath, ...path].filter((n) => n !== node && n !== x);
          const prev = best.get(node);
          if (!prev || u + d < prev.u + prev.d || (u + d === prev.u + prev.d && u < prev.u))
            best.set(node, { u, d, via });
        }
        if (d === depth) break;
        const next: { node: string; path: string[] }[] = [];
        for (const { node, path } of level) {
          for (const c of this.childrenOf(node)) {
            if (!KIN_PARENT_KINDS.includes(c.kind) || seen.has(c.child)) continue;
            seen.add(c.child);
            next.push({ node: c.child, path: [...path, ...(node === ancestor ? [] : [node])] });
          }
        }
        level = next;
      }
    }
    const out: Relative[] = [];
    for (const [y, { u, d, via }] of best) {
      if (u + d <= 1 || (u === 1 && d === 1)) continue;
      out.push({
        other: y,
        word: kinWord(u, d, this.genderAt(y, this.life(y)?.start ?? 0)),
        group: "kin",
        via,
        range: null,
        up: u,
        down: d,
      });
    }
    return out.sort(
      (a, b) => (a.up ?? 0) + (a.down ?? 0) - ((b.up ?? 0) + (b.down ?? 0)) || a.word.localeCompare(b.word),
    );
  }

  /**
   * Step-parents (partners of a parent who are not parents), step-children (children of a
   * partner) and step-siblings (children of a step-parent who share no parent). They hold
   * while the partnership behind them lasts.
   */
  stepRelatives(x: string): Relative[] {
    const out: Relative[] = [];
    const mine = this.parentNodes(x, KIN_PARENT_KINDS);
    const allMine = new Set(this.parentsOf(x).map(parentNode));
    const g = (n: string) => this.genderAt(n, this.life(n)?.start ?? 0);
    for (const p of mine) {
      if (isUnnamed(p)) continue;
      for (const pp of this.partnershipsOf(p)) {
        const q = FamilyTree.partnerOf(pp, p);
        if (allMine.has(q)) continue;
        const { range } = this.partnershipRange(pp);
        out.push({
          other: q,
          word: `step${gendered(["father", "mother", "parent"], g(q))}`,
          group: "step",
          via: [p],
          range,
        });
        for (const c of this.childrenOf(q)) {
          if (!KIN_PARENT_KINDS.includes(c.kind) || c.child === x) continue;
          const theirs = this.parentNodes(c.child, KIN_PARENT_KINDS);
          if (theirs.some((n) => mine.includes(n))) continue;
          out.push({
            other: c.child,
            word: `step${gendered(["brother", "sister", "sibling"], g(c.child))}`,
            group: "sibling",
            via: [p, q],
            range,
            siblingKind: "step",
          });
        }
      }
    }
    for (const pp of this.partnershipsOf(x)) {
      const q = FamilyTree.partnerOf(pp, x);
      const { range } = this.partnershipRange(pp);
      for (const c of this.childrenOf(q)) {
        if (!KIN_PARENT_KINDS.includes(c.kind)) continue;
        if (this.parentNodes(c.child, KIN_PARENT_KINDS).includes(x)) continue;
        out.push({
          other: c.child,
          word: `step${gendered(["son", "daughter", "child"], g(c.child))}`,
          group: "step",
          via: [q],
          range,
        });
      }
    }
    return dedupe(out);
  }

  /** Parents and siblings of partners, partners of siblings and partners of children. */
  inLaws(x: string): Relative[] {
    const out: Relative[] = [];
    const g = (n: string) => this.genderAt(n, this.life(n)?.start ?? 0);
    const blood = (s: Relative) => s.siblingKind !== "step" && s.siblingKind !== "foster";
    for (const pp of this.partnershipsOf(x)) {
      const q = FamilyTree.partnerOf(pp, x);
      const { range } = this.partnershipRange(pp);
      for (const p of this.parentNodes(q, KIN_PARENT_KINDS)) {
        if (isUnnamed(p)) continue;
        out.push({
          other: p,
          word: `${gendered(["father", "mother", "parent"], g(p))}-in-law`,
          group: "in-law",
          via: [q],
          range,
        });
      }
      for (const s of this.siblings(q).filter(blood)) {
        if (s.other === x) continue;
        out.push({
          other: s.other,
          word: `${gendered(["brother", "sister", "sibling"], g(s.other))}-in-law`,
          group: "in-law",
          via: [q],
          range,
        });
      }
    }
    for (const s of this.siblings(x).filter(blood)) {
      for (const pp of this.partnershipsOf(s.other)) {
        const q = FamilyTree.partnerOf(pp, s.other);
        if (q === x) continue;
        out.push({
          other: q,
          word: `${gendered(["brother", "sister", "sibling"], g(q))}-in-law`,
          group: "in-law",
          via: [s.other],
          range: this.partnershipRange(pp).range,
        });
      }
    }
    for (const c of this.childrenOf(x)) {
      if (!KIN_PARENT_KINDS.includes(c.kind)) continue;
      for (const pp of this.partnershipsOf(c.child)) {
        const q = FamilyTree.partnerOf(pp, c.child);
        if (q === x) continue;
        out.push({
          other: q,
          word: `${gendered(["son", "daughter", "child"], g(q))}-in-law`,
          group: "in-law",
          via: [c.child],
          range: this.partnershipRange(pp).range,
        });
      }
    }
    return dedupe(out);
  }

  /** Every parent (birth and adoptive) is dead at t; false when a parent is unnamed or none is known. */
  isOrphanAt(x: string, t: number): boolean {
    const parents = this.parentNodes(x, KIN_PARENT_KINDS);
    if (!parents.length || parents.some(isUnnamed)) return false;
    return parents.every((p) => {
      const end = this.life(p)?.end;
      return end != null && end <= t;
    });
  }

  /** A partner died while partnered, and there is no partner at t. */
  isWidowedAt(x: string, t: number): boolean {
    let widowed = false;
    for (const pp of this.partnershipsOf(x)) {
      const r = this.partnershipRange(pp);
      if (isValidAt(r.range, t)) return false;
      if (r.endedByDeathOf && r.endedByDeathOf !== x && r.range.end !== null && r.range.end <= t)
        widowed = true;
    }
    return widowed;
  }

  /** "second son of 4 children", counted among children of the same birth parents. */
  birthOrder(x: string): { rank: number; of: number; text: string } | null {
    const start = this.life(x)?.start;
    if (start == null) return null;
    const sibs = this.siblings(x).filter(
      (s) => (s.siblingKind === "full" || s.siblingKind === "half") && this.life(s.other)?.start != null,
    );
    if (!sibs.length) return null;
    const g = this.genderAt(x, start);
    const same = sibs.filter((s) => this.genderAt(s.other, this.life(s.other)?.start ?? 0) === g);
    const older = same.filter((s) => (this.life(s.other)?.start as number) < start).length;
    const rank = older + 1;
    const of = sibs.length + 1;
    const word = gendered(["son", "daughter", "child"], g);
    const total = g === "Male" || g === "Female" ? same.length + 1 : of;
    const label = total === 1 ? "only" : rank === 1 ? "eldest" : rank === total ? "youngest" : ordinal(rank);
    return { rank, of, text: `${label} ${word} of ${of} children` };
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function dedupe(list: Relative[]): Relative[] {
  const seen = new Set<string>();
  return list.filter((r) => {
    const key = `${r.other}|${r.word}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
