/**
 * The people part of a person's page at the time cursor t: family (parents, children,
 * siblings, other relatives), partners, bonds with other people, role links, suggestions and
 * warnings. Relatives that follow from other links are worked out here, never stored.
 */
import {
  ATTITUDE_LABELS,
  type Attitude,
  type Bond,
  CHILD_WORD,
  type DateSpan,
  type EndKind,
  type FamilyView,
  FamilyTree,
  type Gender,
  GENDERS,
  MIN_PARENT_AGE,
  PARENT_KIND_LABELS,
  PARENT_WORD,
  PARTNER_FORM_LABELS,
  type Parentage,
  type Partnership,
  type Relative,
  type StartKind,
  type TimeRange,
  type Warning,
  UNNAMED_PREFIX,
  bondLife,
  bondStateAt,
  bondTimeline,
  bondWarnings,
  gendered,
  isUnnamed,
  isValidAt,
  ordinal,
  parentNode,
  partnerWord,
  phaseAt,
  roleKind,
  sortPhases,
  stateAt,
  toCalendarDate,
} from "@lore/core";
import type { WorldDb } from "../db/world-db.js";
import { type Ref, makeFormatter } from "./view.js";

export interface PersonRef extends Ref {
  /** Alive (or existing) at the cursor. Unnamed parents are always false. */
  alive: boolean;
}

export interface PersonViewOptions {
  /** "truth" (default) or "public": what the world believes. */
  family?: FamilyView;
  /** How many generations up and down to look for relatives (3 = second cousins). */
  depth?: number;
}

const attitudeText = (a: Attitude | null | undefined) =>
  a === null || a === undefined ? null : ATTITUDE_LABELS[a];

/** Ages in whole years in the standard calendar. */
function yearsBetween(w: WorldDb, from: number, to: number): number {
  const cal = w.standardCalendar();
  const a = toCalendarDate(from, cal);
  const b = toCalendarDate(to, cal);
  const before = b.month < a.month || (b.month === a.month && b.day < a.day);
  return b.year - a.year - (before ? 1 : 0);
}

/** Lifespan as words, using the start and end kinds. */
export function lifeText(
  fmt: ReturnType<typeof makeFormatter>,
  start: DateSpan | null | undefined,
  end: DateSpan | null | undefined,
  startKind: StartKind,
  endKind: EndKind,
): string | null {
  const s = startKind === "beginning" ? "since the beginning" : start ? fmt.span(start) : null;
  const e = end ? fmt.span(end) : null;
  if (start && end && start.start === end.start && start.end === end.end) return fmt.span(start);
  if (endKind === "before" && e) return `${s ?? "?"} – before ${e}`;
  if (endKind === "unknown") return s ? `${s} – ?` : null;
  if (s && e) return `${s} – ${e}`;
  if (s) return startKind === "beginning" ? s : `from ${s}`;
  return e ? `until ${e}` : null;
}

export function personView(w: WorldDb, id: string, t: number, opts: PersonViewOptions = {}) {
  const view = opts.family ?? "truth";
  const depth = opts.depth ?? 3;
  const fmt = makeFormatter(w);
  const store = w.people;

  // Everyone's lifespan and gender over time, loaded once.
  const lives = new Map<string, { time: TimeRange; type: string; startSpan: DateSpan | null }>();
  for (const r of w.db
    .prepare("SELECT id, type, time_start, time_end, time_start_span FROM entries")
    .all() as {
    id: string;
    type: string;
    time_start: number | null;
    time_end: number | null;
    time_start_span: string | null;
  }[])
    lives.set(r.id, {
      time: { start: r.time_start, end: r.time_end },
      type: r.type,
      startSpan: r.time_start_span ? (JSON.parse(r.time_start_span) as DateSpan) : null,
    });
  const genders = new Map<string, { value: Gender; valid: TimeRange }[]>();
  for (const r of w.db
    .prepare("SELECT entry_id, value, valid_start, valid_end FROM field_values WHERE field = 'gender'")
    .all() as { entry_id: string; value: string; valid_start: number | null; valid_end: number | null }[]) {
    const value = JSON.parse(r.value) as Gender;
    if (!GENDERS.includes(value)) continue;
    const list = genders.get(r.entry_id) ?? [];
    list.push({ value, valid: { start: r.valid_start, end: r.valid_end } });
    genders.set(r.entry_id, list);
  }
  const genderAt = (pid: string, when: number): Gender | undefined => {
    const list = genders.get(pid);
    if (!list?.length) return undefined;
    return (
      list.find((g) => isValidAt(g.valid, when))?.value ??
      [...list].sort((a, b) => (a.valid.start ?? -Infinity) - (b.valid.start ?? -Infinity))[0]?.value
    );
  };
  const life = (pid: string) => lives.get(pid)?.time;
  const unnamed = store.unnamedParents();
  const parentages = store.parentages();
  const partnerships = store.partnerships();
  const tree = new FamilyTree({ parentages, partnerships, unnamed, life, genderAt }, view);
  const alive = (pid: string) => !isUnnamed(pid) && isValidAt(life(pid), t);
  const ref = (pid: string, when = t): PersonRef => {
    if (isUnnamed(pid)) {
      const u = unnamed.find((x) => `${UNNAMED_PREFIX}${x.id}` === pid);
      return { id: pid, name: u?.label ?? "Unknown parent", type: "unnamed", alive: false };
    }
    return { id: pid, name: w.nameAt(pid, when), type: lives.get(pid)?.type ?? "note", alive: alive(pid) };
  };
  const entryRef = (eid: string | undefined) =>
    eid && w.exists(eid) ? { id: eid, name: w.nameAt(eid, t), type: lives.get(eid)?.type ?? "note" } : null;
  const phaseDate = (span: DateSpan | null, at: number | null) =>
    span ? fmt.span(span) : at === null ? null : String(at);
  const me = lives.get(id);
  const myBirth = me?.time.start ?? null;
  const myGender = genderAt(id, t);
  const dismissed = store.dismissed(id);
  const warnings: Warning[] = [];

  /* ------------------------------ self ------------------------------- */
  const row = w.db.prepare("SELECT start_kind, end_kind FROM entries WHERE id = ?").get(id) as {
    start_kind: StartKind;
    end_kind: EndKind;
  };
  let age: number | null = null;
  let ageAtDeath: number | null = null;
  if (myBirth !== null && t >= myBirth) {
    const end = me?.time.end ?? null;
    if (end === null || t < end) age = yearsBetween(w, myBirth, t);
    else if (row.end_kind === "date") ageAtDeath = yearsBetween(w, myBirth, end - 1);
  }
  if (row.start_kind === "beginning")
    warnings.push({
      key: `since-beginning:${id}`,
      message: `${w.nameAt(id, t)} has existed since the beginning. That is unusual for a person; check it is intended (a deity or an immortal, say).`,
    });
  const status: string[] = [];
  if (tree.isOrphanAt(id, t)) status.push("orphan");
  if (tree.isWidowedAt(id, t)) status.push(gendered(["widower", "widow", "widowed"], myGender));

  /* ----------------------------- parents ----------------------------- */
  const parentWord = (p: Parentage) => {
    const g = tree.genderAt(parentNode(p), myBirth ?? t);
    const base = gendered(PARENT_WORD, g);
    switch (p.kind) {
      case "biological":
        return base;
      case "adoptive":
        return `adoptive ${base}`;
      case "raised_by":
        return `foster ${base} (raised by)`;
      case "guardian":
        return "guardian";
      case "step":
        return `step${base}`;
      case "created":
        return "creator";
    }
  };
  const legitimacyAt = (p: Parentage) => phaseAt(p.legitimacy, t)?.value ?? null;
  const linkTime = (p: { valid?: TimeRange; spans?: { start: DateSpan | null; end: DateSpan | null } }) =>
    fmt.range(p.spans ?? null);
  const linkCurrent = (p: Parentage) =>
    p.kind === "biological" || p.kind === "created" ? true : isValidAt(p.valid, t);
  const parentageView = (p: Parentage, from: "child" | "parent") => ({
    id: p.id,
    kind: p.kind,
    kindLabel: PARENT_KIND_LABELS[p.kind],
    knowledge: p.knowledge,
    legitimacy: legitimacyAt(p),
    legitimacyHistory: sortPhases(p.legitimacy).map((l) => ({
      date: phaseDate(l.span, l.at),
      value: l.value,
    })),
    separation: p.separation
      ? {
          kind: p.separation.kind,
          date: phaseDate(p.separation.span, p.separation.at),
          event: entryRef(p.separation.event),
        }
      : null,
    time: linkTime(p),
    current: linkCurrent(p),
    note: p.note ?? null,
    override: overrideText(p.override, from === "child" ? ["fromA", "fromB"] : ["fromB", "fromA"]),
    edit: store.parentageInput(p),
  });
  // A parentage's override: fromA = the child's attitude, fromB = the parent's.
  function overrideText(
    o: { fromA?: Attitude; fromB?: Attitude } | undefined,
    [mine, theirs]: ["fromA" | "fromB", "fromA" | "fromB"],
  ) {
    if (!o) return null;
    return { mine: attitudeText(o[mine]), theirs: attitudeText(o[theirs]) };
  }
  // Every parent link that is not counted in this view still shows, marked by its knowledge.
  const allMyParentLinks = parentages.filter((p) => p.child === id);
  const parents = allMyParentLinks.map((p) => ({
    ...parentageView(p, "child"),
    parent: ref(parentNode(p)),
    word: parentWord(p),
    counted: tree.parentsOf(id).includes(p),
  }));
  const bioParents = tree.parentsOf(id).filter((p) => p.kind === "biological");
  if (bioParents.length > 2)
    warnings.push({
      key: `bio-parents:${id}`,
      message: `${w.nameAt(id, t)} has ${bioParents.length} biological parents.`,
    });
  for (const p of allMyParentLinks) {
    if (!p.parent || (p.kind !== "biological" && p.kind !== "created")) continue;
    const pl = life(p.parent);
    if (myBirth === null || !pl) continue;
    const pname = w.nameAt(p.parent, t);
    if (pl.start !== null && pl.start >= myBirth)
      warnings.push({ key: `parent-younger:${p.id}`, message: `${pname} is born after their child.` });
    else if (pl.start !== null && myBirth - pl.start < MIN_PARENT_AGE)
      warnings.push({
        key: `parent-young:${p.id}`,
        message: `${pname} is younger than 12 at the birth of their child.`,
      });
    if (
      p.kind === "biological" &&
      genderAt(p.parent, myBirth) === "Female" &&
      pl.end !== null &&
      pl.end <= myBirth
    )
      warnings.push({ key: `mother-dead:${p.id}`, message: `${pname} died before giving birth.` });
  }

  /* ----------------------------- children ---------------------------- */
  const myChildLinks = parentages.filter((p) => parentNode(p) === id);
  const groups = new Map<string, { otherParent: PersonRef | null; children: unknown[] }>();
  const sortedChildren = [...myChildLinks].sort(
    (a, b) => (life(a.child)?.start ?? Infinity) - (life(b.child)?.start ?? Infinity),
  );
  for (const p of sortedChildren) {
    const others = tree
      .parentsOf(p.child)
      .filter((q) => parentNode(q) !== id && (q.kind === p.kind || q.kind === "biological"));
    const other = others[0] ? parentNode(others[0]) : "";
    const group = groups.get(other) ?? { otherParent: other ? ref(other) : null, children: [] };
    const legit = legitimacyAt(p);
    const word = gendered(CHILD_WORD, genderAt(p.child, t));
    group.children.push({
      ...parentageView(p, "parent"),
      child: ref(p.child),
      word: p.kind === "biological" ? word : `${PARENT_KIND_LABELS[p.kind]} ${word}`,
      illegitimate: legit === "illegitimate",
      counted: tree.parentsOf(p.child).includes(p),
    });
    groups.set(other, group);
  }

  /* ------------------------ siblings and kin ------------------------- */
  const hidden = new Set(store.hiddenKin(id));
  const relativeView = (r: Relative) => {
    const st = r.range ? stateAt(r.range, t) : "current";
    return {
      other: ref(r.other),
      word: st === "former" ? `former ${r.word}` : r.word,
      group: r.group,
      siblingKind: r.siblingKind ?? null,
      twin: r.twin ?? false,
      via: r.via.map((v) => ref(v)),
      state: st,
      pinned: !!store.bondOf(id, r.other),
    };
  };
  const visible = (r: Relative) => !hidden.has(r.other) && !isUnnamed(r.other);
  const siblingsRaw = tree.siblings(id);
  const siblings = siblingsRaw
    .filter(visible)
    .map(relativeView)
    .filter((r) => r.state !== "future");
  const kinRaw = tree.kin(id, depth);
  const directIds = new Set([
    ...siblingsRaw.map((s) => s.other),
    ...parents.map((p) => p.parent.id),
    ...myChildLinks.map((c) => c.child),
  ]);
  const kin = kinRaw.filter((r) => visible(r) && !directIds.has(r.other)).map(relativeView);
  const inLaws = tree
    .inLaws(id)
    .filter(visible)
    .map(relativeView)
    .filter((r) => r.state !== "future");
  const steps = tree
    .stepRelatives(id)
    .filter((r) => r.group === "step" && visible(r))
    .map(relativeView)
    .filter((r) => r.state !== "future");
  const kinWordOf = new Map<string, string>();
  for (const r of [...siblingsRaw, ...kinRaw, ...tree.inLaws(id), ...tree.stepRelatives(id)])
    if (!kinWordOf.has(r.other)) kinWordOf.set(r.other, r.word);
  for (const p of parents) kinWordOf.set(p.parent.id, p.word);
  for (const p of myChildLinks) kinWordOf.set(p.child, gendered(CHILD_WORD, genderAt(p.child, t)));

  /* ----------------------------- partners ---------------------------- */
  const myPartnerships = partnerships
    .filter((p) => p.a === id || p.b === id)
    .sort(
      (a, b) => (tree.partnershipRange(a).range.start ?? 0) - (tree.partnershipRange(b).range.start ?? 0),
    );
  const partners = myPartnerships.map((p: Partnership, i) => {
    const other = FamilyTree.partnerOf(p, id);
    const { range, endedByDeathOf } = tree.partnershipRange(p);
    const st = stateAt(range, t);
    const form = (phaseAt(p.forms, t) ?? sortPhases(p.forms)[0])!.value;
    const og = genderAt(other, t);
    const claimant = p.recognisedBy === "both" ? null : p.recognisedBy === "a" ? p.a : p.b;
    let word = partnerWord(form, og);
    if (claimant) word = `claimed ${word}`;
    if (st === "former") word = endedByDeathOf === other ? `late ${word}` : `former ${word}`;
    const endReason = p.endReason ?? (endedByDeathOf ? "death" : null);
    const fromA = p.a === id;
    return {
      id: p.id,
      n: i + 1,
      other: ref(other),
      word,
      form,
      formLabel: PARTNER_FORM_LABELS[form],
      forms: sortPhases(p.forms).map((f) => ({
        date: phaseDate(f.span, f.at),
        value: PARTNER_FORM_LABELS[f.value],
      })),
      arrangement: p.arrangement ?? null,
      claimedBy: claimant ? ref(claimant) : null,
      time: fmt.range(p.spans ?? null),
      range,
      state: st,
      endReason,
      annulled: p.endReason === "annulment",
      event: entryRef(p.event),
      knowledge: p.knowledge,
      counted: tree.partnershipsOf(id).includes(p),
      note: p.note ?? null,
      override: overrideText(p.override, fromA ? ["fromA", "fromB"] : ["fromB", "fromA"]),
      edit: store.partnershipInput(p),
      ordinalLabel: `${ordinal(i + 1)} partner`,
    };
  });

  /* ------------------------------ bonds ------------------------------ */
  const myBonds = store.bonds("WHERE a_id = ? OR b_id = ?", [id, id]);
  const bonds = myBonds.map((b: Bond) => {
    const other = b.a === id ? b.b : b.a;
    const mineDir = b.a === id ? "ab" : "ba";
    const theirDir = mineDir === "ab" ? "ba" : "ab";
    const bl = bondLife(life(b.a), life(b.b));
    const s = bondStateAt(b, t, bl);
    const nameOf = (side: "a" | "b") => w.nameAt(side === "a" ? b.a : b.b, t);
    const holderText = (h: "both" | "a" | "b" | undefined) =>
      h && h !== "both" ? `only ${nameOf(h)}` : null;
    const dirNames = (d: "ab" | "ba" | "both") =>
      d === "ab"
        ? [nameOf("a"), nameOf("b")]
        : d === "ba"
          ? [nameOf("b"), nameOf("a")]
          : [nameOf("a"), nameOf("b")];
    const timeline = bondTimeline(b).map((m) => {
      let text: string;
      if (m.layer === "cohabitation") {
        const place = m.place ? entryRef(m.place)?.name : null;
        text = m.starts ? `start living together${place ? ` in ${place}` : ""}` : "stop living together";
      } else if (m.layer === "attitude") {
        const [f, to] = dirNames(m.dir);
        text = `${f} → ${to}: ${attitudeText(m.phase?.attitude) ?? "attitude not set"}`;
      } else if (m.layer === "sentiment") {
        const [f, to] = dirNames(m.dir);
        text = `${f} → ${to}: ${m.phase?.labels?.length ? m.phase.labels.join(", ") : "no particular feeling"}`;
      } else {
        const labels = m.phase?.labels ?? [];
        const one = holderText(m.phase?.holder);
        text = labels.length ? `${labels.join(" and ")}${one ? ` (${one})` : ""}` : "no informal link";
      }
      return {
        date: m.at === null ? "from the start" : phaseDate(m.span, m.at),
        layer: m.layer,
        text,
        note: m.phase?.note ?? null,
        event: entryRef(m.phase?.event),
      };
    });
    for (const wrn of bondWarnings(b, bl, { a: nameOf("a"), b: nameOf("b") })) warnings.push(wrn);
    return {
      id: b.id,
      other: ref(other),
      kinship: kinWordOf.get(other) ?? null,
      informal: s.informal ? { labels: s.informal.labels, oneSided: holderText(s.informal.holder) } : null,
      former: s.former.map((l) => `former ${l}`),
      attitude: { mine: attitudeText(s.attitude[mineDir]), theirs: attitudeText(s.attitude[theirDir]) },
      attitudeValue: { mine: s.attitude[mineDir], theirs: s.attitude[theirDir] },
      sentiments: { mine: s.sentiments[mineDir], theirs: s.sentiments[theirDir] },
      cohabiting: s.cohabiting,
      twin: b.twin ?? null,
      note: b.note ?? null,
      timeline,
      edit: store.bondInput(b, id),
    };
  });

  /* ------------------------------ roles ------------------------------ */
  const roles = store.roles("WHERE holder_id = ? OR other_id = ?", [id, id]).map((r) => {
    const kind = roleKind(r.kind);
    const mine = r.holder === id;
    const other = mine ? r.other : r.holder;
    return {
      id: r.id,
      kind: r.kind,
      group: kind?.group ?? "professional",
      label: kind ? (mine || kind.symmetric ? kind.forward : kind.reverse) : r.kind,
      other: ref(other),
      time: fmt.range(r.spans ?? null),
      current: isValidAt(r.valid, t) && isValidAt(bondLife(life(r.holder), life(r.other)), t),
      note: r.note ?? null,
      override: overrideText(r.override, mine ? ["fromA", "fromB"] : ["fromB", "fromA"]),
      edit: store.roleInput(r),
    };
  });

  /* --------------------- suggestions from residences -------------------- */
  const { suggestions, neighbours } = residenceSuggestions(w, id, myBonds, ref);

  return {
    gender: myGender ?? null,
    startKind: row.start_kind,
    endKind: row.end_kind,
    age,
    ageAtDeath,
    alive: alive(id),
    status,
    birthOrder: tree.birthOrder(id)?.text ?? null,
    birthYear: myBirth === null ? null : toCalendarDate(myBirth, w.standardCalendar()).year,
    familyView: view,
    depth,
    parents,
    children: [...groups.values()],
    siblings,
    kin,
    inLaws,
    steps,
    hidden: [...hidden].map((h) => ref(h)),
    partners,
    bonds,
    roles,
    suggestions,
    neighbours,
    warnings: warnings.filter((x) => !dismissed.has(x.key)),
    dismissedCount: warnings.filter((x) => dismissed.has(x.key)).length,
  };
}

export type PersonView = ReturnType<typeof personView>;

/**
 * Living together and neighbours, suggested from "lives in" relations: two people who live in
 * the same building, floor or room at the same time may live together; two who live in
 * different buildings of the same street or district are neighbours. You accept or reject each.
 */
function residenceSuggestions(w: WorldDb, id: string, myBonds: Bond[], ref: (pid: string) => PersonRef) {
  const rows = w.db
    .prepare(
      `SELECT r.from_id AS person, r.to_id AS place, p.type AS place_type,
              max(coalesce(r.valid_start, -9e18), coalesce(f.time_start, -9e18), coalesce(p.time_start, -9e18)) AS s,
              min(coalesce(r.valid_end, 9e18), coalesce(f.time_end, 9e18), coalesce(p.time_end, 9e18)) AS e
       FROM relations r JOIN entries f ON f.id = r.from_id JOIN entries p ON p.id = r.to_id
       WHERE r.kind = 'lives_in'`,
    )
    .all() as { person: string; place: string; place_type: string; s: number; e: number }[];
  // A home is a building or a room: a place of the Structure or Room form.
  const homeForm = w.db.prepare(
    "SELECT 1 FROM picks WHERE entry_id = ? AND slot = 'form' AND block IN ('form-structure', 'form-room')",
  );
  const homes = new Map<string, boolean>();
  const isHome = (place: string) => {
    if (!homes.has(place)) homes.set(place, !!homeForm.get(place));
    return homes.get(place)!;
  };
  const mine = rows.filter((r) => r.person === id && isHome(r.place));
  const others = rows.filter((r) => r.person !== id && w.isPerson(r.person) && isHome(r.place));
  const suggestions: {
    kind: "cohabitation" | "neighbour";
    other: PersonRef;
    place: Ref;
    otherPlace: Ref | null;
    from: number | null;
    to: number | null;
  }[] = [];
  const neighbours: PersonRef[] = [];
  const seen = new Set<string>();
  const placeRef = (pid: string): Ref => ({ id: pid, name: w.nameAt(pid, 0), type: "place" });
  for (const m of mine) {
    for (const o of others) {
      const s = Math.max(m.s, o.s);
      const e = Math.min(m.e, o.e);
      if (s >= e) continue;
      let kind: "cohabitation" | "neighbour" | null = null;
      if (m.place === o.place) kind = "cohabitation";
      else {
        const at = s < -8e18 ? 0 : s;
        const pm = w.parentAt(m.place, at);
        if (pm && pm === w.parentAt(o.place, at)) kind = "neighbour";
      }
      if (!kind) continue;
      const key = `${kind}|${o.person}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const choice = w.people.suggestionChoice(id, o.person, kind);
      if (choice === "accepted" && kind === "neighbour") neighbours.push(ref(o.person));
      if (choice) continue;
      if (kind === "cohabitation") {
        const bond = myBonds.find((b) => b.a === o.person || b.b === o.person);
        if (bond?.cohabitations.length) continue;
      }
      suggestions.push({
        kind,
        other: ref(o.person),
        place: placeRef(m.place),
        otherPlace: kind === "neighbour" ? placeRef(o.place) : null,
        from: s < -8e18 ? null : s,
        to: e > 8e18 ? null : e,
      });
    }
  }
  // Accepted neighbours whose residences have since changed still show.
  for (const c of w.db
    .prepare(
      "SELECT a_id, b_id FROM suggestion_choices WHERE kind = 'neighbour' AND choice = 'accepted' AND (a_id = ? OR b_id = ?)",
    )
    .all(id, id) as { a_id: string; b_id: string }[]) {
    const other = c.a_id === id ? c.b_id : c.a_id;
    if (!neighbours.some((n) => n.id === other)) neighbours.push(ref(other));
  }
  return { suggestions, neighbours };
}
