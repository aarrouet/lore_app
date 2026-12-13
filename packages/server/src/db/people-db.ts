/**
 * Storage of family, partners, bonds and roles between people. All SQL for the people model
 * lives here; WorldDb owns one PeopleStore.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  type Bond,
  type BondPhase,
  type Cohabitation,
  type DateSpan,
  type DateTextContext,
  type Parentage,
  type Partnership,
  type PeopleData,
  type RangeSpans,
  type RoleLink,
  type TimeRange,
  type UnnamedParent,
  DEFAULT_SENTIMENT_LABELS,
  PeopleDataSchema,
  addSiblings,
  rangeToText,
  roleKind,
  spanToText,
} from "@lore/core";
import { InputError, NotFoundError } from "../errors.js";
import {
  type BondInput,
  BondInputSchema,
  type ParentageInput,
  ParentageInputSchema,
  type PartnershipInput,
  PartnershipInputSchema,
  type RoleInput,
  RoleInputSchema,
  UnnamedInputSchema,
} from "./people-input.js";

export interface PeopleHelpers {
  parseTime(text: string | undefined, what: string): { valid: TimeRange; spans: RangeSpans } | undefined;
  dateContext(): DateTextContext;
  requireEntry(id: string, what: string): void;
  isPerson(id: string): boolean;
  title(id: string): string;
}

interface SpannedRow {
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}

const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
const parseSpan = (s: string | null): DateSpan | null => (s ? (JSON.parse(s) as DateSpan) : null);
const opt = <K extends string, V>(key: K, v: V | null | undefined) =>
  (v === null || v === undefined || v === "" ? {} : { [key]: v }) as Partial<Record<K, V>>;
function rowRange(row: SpannedRow): { valid?: TimeRange; spans?: RangeSpans } {
  if (row.valid_start === null && row.valid_end === null && !row.start_span && !row.end_span) return {};
  return {
    valid: { start: row.valid_start, end: row.valid_end },
    spans: { start: parseSpan(row.start_span), end: parseSpan(row.end_span) },
  };
}
function spanColumns(valid?: TimeRange, spans?: RangeSpans) {
  return {
    valid_start: valid?.start ?? null,
    valid_end: valid?.end ?? null,
    start_span: json(spans?.start),
    end_span: json(spans?.end),
  };
}

export class PeopleStore {
  constructor(
    private readonly db: Database.Database,
    private readonly h: PeopleHelpers,
  ) {}

  /* ------------------------------ reading ----------------------------- */

  unnamedParents(): UnnamedParent[] {
    return (
      this.db.prepare("SELECT * FROM unnamed_parents ORDER BY rowid").all() as {
        id: string;
        label: string;
        gender: string | null;
      }[]
    ).map((r) => ({ id: r.id, label: r.label, ...opt("gender", r.gender as UnnamedParent["gender"]) }));
  }

  parentages(where = "", params: unknown[] = []): Parentage[] {
    const rows = this.db
      .prepare(`SELECT * FROM parentages ${where} ORDER BY rowid`)
      .all(...params) as (SpannedRow & {
      id: string;
      child_id: string;
      parent_id: string | null;
      unnamed_id: string | null;
      kind: Parentage["kind"];
      legitimacy: string;
      separation: string | null;
      knowledge: Parentage["knowledge"];
      note: string | null;
      override: string | null;
    })[];
    return rows.map((r) => ({
      id: r.id,
      child: r.child_id,
      ...opt("parent", r.parent_id),
      ...opt("unnamed", r.unnamed_id),
      kind: r.kind,
      legitimacy: JSON.parse(r.legitimacy) as Parentage["legitimacy"],
      ...opt("separation", r.separation ? (JSON.parse(r.separation) as Parentage["separation"]) : null),
      knowledge: r.knowledge,
      ...opt("note", r.note),
      ...opt("override", r.override ? (JSON.parse(r.override) as Parentage["override"]) : null),
      ...rowRange(r),
    }));
  }

  partnerships(where = "", params: unknown[] = []): Partnership[] {
    const rows = this.db
      .prepare(`SELECT * FROM partnerships ${where} ORDER BY coalesce(valid_start, -9e18), rowid`)
      .all(...params) as (SpannedRow & {
      id: string;
      a_id: string;
      b_id: string;
      forms: string;
      arrangement: string | null;
      end_reason: string | null;
      recognised_by: Partnership["recognisedBy"];
      event_id: string | null;
      knowledge: Partnership["knowledge"];
      note: string | null;
      override: string | null;
    })[];
    return rows.map((r) => ({
      id: r.id,
      a: r.a_id,
      b: r.b_id,
      forms: JSON.parse(r.forms) as Partnership["forms"],
      ...opt("arrangement", r.arrangement as Partnership["arrangement"]),
      ...opt("endReason", r.end_reason as Partnership["endReason"]),
      recognisedBy: r.recognised_by,
      ...opt("event", r.event_id),
      knowledge: r.knowledge,
      ...opt("note", r.note),
      ...opt("override", r.override ? (JSON.parse(r.override) as Partnership["override"]) : null),
      ...rowRange(r),
    }));
  }

  bonds(where = "", params: unknown[] = []): Bond[] {
    const rows = this.db.prepare(`SELECT * FROM bonds ${where} ORDER BY rowid`).all(...params) as {
      id: string;
      a_id: string;
      b_id: string;
      note: string | null;
      twin: Bond["twin"] | null;
    }[];
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const marks = ids.map(() => "?").join(", ");
    const phases = this.db
      .prepare(`SELECT * FROM bond_phases WHERE bond_id IN (${marks}) ORDER BY coalesce(at, -9e18), id`)
      .all(...ids) as {
      bond_id: string;
      layer: BondPhase["layer"];
      dir: BondPhase["dir"];
      at: number | null;
      span: string | null;
      value: string;
      event_id: string | null;
      note: string | null;
    }[];
    const cohabs = this.db
      .prepare(
        `SELECT * FROM cohabitations WHERE bond_id IN (${marks}) ORDER BY coalesce(valid_start, -9e18), id`,
      )
      .all(...ids) as (SpannedRow & { bond_id: string; place_id: string | null; note: string | null })[];
    return rows.map((r) => ({
      id: r.id,
      a: r.a_id,
      b: r.b_id,
      ...opt("note", r.note),
      ...opt("twin", r.twin),
      phases: phases
        .filter((p) => p.bond_id === r.id)
        .map((p) => ({
          layer: p.layer,
          dir: p.dir,
          at: p.at,
          span: parseSpan(p.span),
          ...(JSON.parse(p.value) as Pick<BondPhase, "attitude" | "labels" | "holder">),
          ...opt("event", p.event_id),
          ...opt("note", p.note),
        })),
      cohabitations: cohabs
        .filter((c) => c.bond_id === r.id)
        .map((c) => ({ ...opt("place", c.place_id), ...opt("note", c.note), ...rowRange(c) })),
    }));
  }

  roles(where = "", params: unknown[] = []): RoleLink[] {
    const rows = this.db
      .prepare(`SELECT * FROM role_links ${where} ORDER BY coalesce(valid_start, -9e18), rowid`)
      .all(...params) as (SpannedRow & {
      id: string;
      kind: string;
      holder_id: string;
      other_id: string;
      note: string | null;
      override: string | null;
    })[];
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      holder: r.holder_id,
      other: r.other_id,
      ...opt("note", r.note),
      ...opt("override", r.override ? (JSON.parse(r.override) as RoleLink["override"]) : null),
      ...rowRange(r),
    }));
  }

  /** Everything, in the shape of an export. */
  data(): PeopleData {
    return PeopleDataSchema.parse({
      unnamedParents: this.unnamedParents(),
      parentages: this.parentages(),
      partnerships: this.partnerships(),
      bonds: this.bonds(),
      roles: this.roles(),
      hiddenKin: (
        this.db.prepare("SELECT person_id, other_id FROM kin_hidden ORDER BY rowid").all() as {
          person_id: string;
          other_id: string;
        }[]
      ).map((r) => ({ person: r.person_id, other: r.other_id })),
      dismissed: (
        this.db.prepare("SELECT entry_id, key FROM dismissed_warnings ORDER BY rowid").all() as {
          entry_id: string;
          key: string;
        }[]
      ).map((r) => ({ entry: r.entry_id, key: r.key })),
      suggestionChoices: (
        this.db.prepare("SELECT * FROM suggestion_choices ORDER BY rowid").all() as {
          a_id: string;
          b_id: string;
          kind: "cohabitation" | "neighbour";
          choice: "accepted" | "rejected";
        }[]
      ).map((r) => ({ a: r.a_id, b: r.b_id, kind: r.kind, choice: r.choice })),
      sentimentLabels: this.customSentiments(),
    });
  }

  /* ------------------------------ writing ----------------------------- */

  /** Fill the tables from data (an import, or converted old relations). */
  insertAll(data: PeopleData): void {
    for (const u of data.unnamedParents) this.insertUnnamed(u);
    for (const p of data.parentages) this.insertParentage(p);
    for (const p of data.partnerships) this.insertPartnership(p);
    for (const b of data.bonds) this.insertBond(b);
    for (const r of data.roles) this.insertRole(r);
    const hide = this.db.prepare("INSERT OR IGNORE INTO kin_hidden (person_id, other_id) VALUES (?, ?)");
    for (const x of data.hiddenKin) hide.run(x.person, x.other);
    const dis = this.db.prepare("INSERT OR IGNORE INTO dismissed_warnings (entry_id, key) VALUES (?, ?)");
    for (const x of data.dismissed) dis.run(x.entry, x.key);
    const sug = this.db.prepare(
      "INSERT OR REPLACE INTO suggestion_choices (a_id, b_id, kind, choice) VALUES (?, ?, ?, ?)",
    );
    for (const x of data.suggestionChoices) sug.run(x.a, x.b, x.kind, x.choice);
    if (data.sentimentLabels.length) this.setCustomSentiments(data.sentimentLabels);
  }

  /** Remove every people record (before writing them all again). */
  clearAll(): void {
    for (const table of [
      "parentages",
      "unnamed_parents",
      "partnerships",
      "bonds",
      "role_links",
      "kin_hidden",
      "dismissed_warnings",
      "suggestion_choices",
    ])
      this.db.prepare(`DELETE FROM ${table}`).run();
  }

  private insertUnnamed(u: UnnamedParent): void {
    this.db
      .prepare("INSERT INTO unnamed_parents (id, label, gender) VALUES (?, ?, ?)")
      .run(u.id, u.label, u.gender ?? null);
  }

  private insertParentage(p: Parentage): void {
    this.db
      .prepare(
        `INSERT INTO parentages (id, child_id, parent_id, unnamed_id, kind, legitimacy, separation, knowledge, note, override,
           valid_start, valid_end, start_span, end_span)
         VALUES (@id, @child, @parent, @unnamed, @kind, @legitimacy, @separation, @knowledge, @note, @override,
           @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: p.id,
        child: p.child,
        parent: p.parent ?? null,
        unnamed: p.unnamed ?? null,
        kind: p.kind,
        legitimacy: JSON.stringify(p.legitimacy),
        separation: json(p.separation),
        knowledge: p.knowledge,
        note: p.note ?? null,
        override: json(p.override),
        ...spanColumns(p.valid, p.spans),
      });
  }

  private insertPartnership(p: Partnership): void {
    this.db
      .prepare(
        `INSERT INTO partnerships (id, a_id, b_id, forms, arrangement, end_reason, recognised_by, event_id, knowledge, note, override,
           valid_start, valid_end, start_span, end_span)
         VALUES (@id, @a, @b, @forms, @arrangement, @endReason, @recognisedBy, @event, @knowledge, @note, @override,
           @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: p.id,
        a: p.a,
        b: p.b,
        forms: JSON.stringify(p.forms),
        arrangement: p.arrangement ?? null,
        endReason: p.endReason ?? null,
        recognisedBy: p.recognisedBy,
        event: p.event ?? null,
        knowledge: p.knowledge,
        note: p.note ?? null,
        override: json(p.override),
        ...spanColumns(p.valid, p.spans),
      });
  }

  private insertBond(b: Bond): void {
    this.db
      .prepare("INSERT INTO bonds (id, a_id, b_id, note, twin) VALUES (?, ?, ?, ?, ?)")
      .run(b.id, b.a, b.b, b.note ?? null, b.twin ?? null);
    this.writeBondLayers(b);
  }

  private writeBondLayers(b: Bond): void {
    this.db.prepare("DELETE FROM bond_phases WHERE bond_id = ?").run(b.id);
    this.db.prepare("DELETE FROM cohabitations WHERE bond_id = ?").run(b.id);
    const insPhase = this.db.prepare(
      "INSERT INTO bond_phases (bond_id, layer, dir, at, span, value, event_id, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const p of b.phases) {
      const value =
        p.layer === "attitude"
          ? { attitude: p.attitude ?? null }
          : p.layer === "informal"
            ? { labels: p.labels ?? [], holder: p.holder ?? "both" }
            : { labels: p.labels ?? [] };
      insPhase.run(
        b.id,
        p.layer,
        p.dir,
        p.at,
        json(p.span),
        JSON.stringify(value),
        p.event ?? null,
        p.note ?? null,
      );
    }
    const insCohab = this.db.prepare(
      `INSERT INTO cohabitations (bond_id, place_id, note, valid_start, valid_end, start_span, end_span)
       VALUES (@bond, @place, @note, @valid_start, @valid_end, @start_span, @end_span)`,
    );
    for (const c of b.cohabitations)
      insCohab.run({
        bond: b.id,
        place: c.place ?? null,
        note: c.note ?? null,
        ...spanColumns(c.valid, c.spans),
      });
  }

  private insertRole(r: RoleLink): void {
    this.db
      .prepare(
        `INSERT INTO role_links (id, kind, holder_id, other_id, note, override, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @kind, @holder, @other, @note, @override, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: r.id,
        kind: r.kind,
        holder: r.holder,
        other: r.other,
        note: r.note ?? null,
        override: json(r.override),
        ...spanColumns(r.valid, r.spans),
      });
  }

  /* ----------------------------- from input ---------------------------- */

  private requirePerson(id: string, what: string): void {
    this.h.requireEntry(id, what);
    if (!this.h.isPerson(id)) throw new InputError(`${what}: ${this.h.title(id)} is not a person`);
  }

  /** One date for a phase: its start is when the phase begins. Empty = from the start. */
  private phaseDate(text: string | undefined, what: string): { at: number | null; span: DateSpan | null } {
    if (!text?.trim()) return { at: null, span: null };
    if (text.includes("..")) throw new InputError(`${what}: give one date, not a range`);
    const r = this.h.parseTime(text, what);
    return { at: r?.valid.start ?? null, span: r?.spans.start ?? null };
  }

  private phaseText(span: DateSpan | null, at: number | null): string | undefined {
    if (span) return spanToText(span, this.h.dateContext());
    return at === null ? undefined : String(at);
  }

  private rangeText(spans?: RangeSpans): string | undefined {
    if (!spans) return undefined;
    return rangeToText(spans.start, spans.end, this.h.dateContext()) || undefined;
  }

  private parentageFrom(id: string, raw: ParentageInput): Parentage {
    const input = ParentageInputSchema.parse(raw);
    this.requirePerson(input.child, "Child");
    if (!!input.parent === !!input.unnamed) throw new InputError("Give a parent, or an unnamed parent");
    if (input.parent) {
      this.requirePerson(input.parent, "Parent");
      if (input.parent === input.child) throw new InputError("Someone cannot be their own parent");
    }
    if (input.unnamed && !this.unnamedParents().some((u) => u.id === input.unnamed))
      throw new InputError(`No unnamed parent "${input.unnamed}"`);
    const time = this.h.parseTime(input.time, "Parent link dates");
    const sep = input.separation;
    if (sep?.event) this.h.requireEntry(sep.event, "Separation event");
    const sepDate = sep ? this.phaseDate(sep.date, "Separation date") : null;
    return {
      id,
      child: input.child,
      ...opt("parent", input.parent),
      ...opt("unnamed", input.unnamed),
      kind: input.kind,
      legitimacy: input.legitimacy.map((l) => ({
        ...this.phaseDate(l.from, "Legitimacy date"),
        value: l.value,
      })),
      ...(sep && sepDate ? { separation: { kind: sep.kind, ...sepDate, ...opt("event", sep.event) } } : {}),
      knowledge: input.knowledge,
      ...opt("note", input.note?.trim()),
      ...opt("override", input.override && Object.keys(input.override).length ? input.override : null),
      ...(time ? { valid: time.valid, spans: time.spans } : {}),
    };
  }

  createParentage(raw: ParentageInput): string {
    const p = this.parentageFrom(ulid().toLowerCase(), raw);
    const dup = this.parentages("WHERE child_id = ? AND coalesce(parent_id, unnamed_id) = ? AND kind = ?", [
      p.child,
      p.parent ?? p.unnamed,
      p.kind,
    ]);
    if (dup.length) throw new InputError("This parent link already exists");
    this.insertParentage(p);
    return p.id;
  }

  updateParentage(id: string, raw: ParentageInput): void {
    this.parentage(id);
    const p = this.parentageFrom(id, raw);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM parentages WHERE id = ?").run(id);
      this.insertParentage(p);
    })();
  }

  parentage(id: string): Parentage {
    const p = this.parentages("WHERE id = ?", [id])[0];
    if (!p) throw new NotFoundError(`No parent link "${id}"`);
    return p;
  }

  deleteParentage(id: string): void {
    if (this.db.prepare("DELETE FROM parentages WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No parent link "${id}"`);
  }

  parentageInput(p: Parentage): ParentageInput {
    return {
      child: p.child,
      ...opt("parent", p.parent),
      ...opt("unnamed", p.unnamed),
      kind: p.kind,
      legitimacy: p.legitimacy.map((l) => ({ ...opt("from", this.phaseText(l.span, l.at)), value: l.value })),
      separation: p.separation
        ? {
            kind: p.separation.kind,
            ...opt("date", this.phaseText(p.separation.span, p.separation.at)),
            ...opt("event", p.separation.event),
          }
        : null,
      knowledge: p.knowledge,
      ...opt("note", p.note),
      ...opt("time", this.rangeText(p.spans)),
      ...opt("override", p.override),
    };
  }

  private partnershipFrom(id: string, raw: PartnershipInput): Partnership {
    const input = PartnershipInputSchema.parse(raw);
    this.requirePerson(input.a, "Partner");
    this.requirePerson(input.b, "Partner");
    if (input.a === input.b) throw new InputError("A partnership needs two different people");
    if (input.event) this.h.requireEntry(input.event, "Wedding or betrothal event");
    const time = this.h.parseTime(input.time, "Partnership dates");
    const forms = input.forms.map((f) => ({ ...this.phaseDate(f.from, "Form date"), value: f.value }));
    return {
      id,
      a: input.a,
      b: input.b,
      forms,
      ...opt("arrangement", input.arrangement),
      ...opt("endReason", input.endReason),
      recognisedBy: input.recognisedBy,
      ...opt("event", input.event),
      knowledge: input.knowledge,
      ...opt("note", input.note?.trim()),
      ...opt("override", input.override && Object.keys(input.override).length ? input.override : null),
      ...(time ? { valid: time.valid, spans: time.spans } : {}),
    };
  }

  createPartnership(raw: PartnershipInput): string {
    const p = this.partnershipFrom(ulid().toLowerCase(), raw);
    this.insertPartnership(p);
    return p.id;
  }

  updatePartnership(id: string, raw: PartnershipInput): void {
    this.partnership(id);
    const p = this.partnershipFrom(id, raw);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM partnerships WHERE id = ?").run(id);
      this.insertPartnership(p);
    })();
  }

  partnership(id: string): Partnership {
    const p = this.partnerships("WHERE id = ?", [id])[0];
    if (!p) throw new NotFoundError(`No partnership "${id}"`);
    return p;
  }

  deletePartnership(id: string): void {
    if (this.db.prepare("DELETE FROM partnerships WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No partnership "${id}"`);
  }

  partnershipInput(p: Partnership): PartnershipInput {
    return {
      a: p.a,
      b: p.b,
      forms: p.forms.map((f) => ({ ...opt("from", this.phaseText(f.span, f.at)), value: f.value })),
      arrangement: p.arrangement ?? null,
      endReason: p.endReason ?? null,
      recognisedBy: p.recognisedBy,
      event: p.event ?? null,
      knowledge: p.knowledge,
      ...opt("note", p.note),
      ...opt("time", this.rangeText(p.spans)),
      ...opt("override", p.override),
    };
  }

  /** The bond of two people, if they have one. */
  bondOf(x: string, y: string): Bond | undefined {
    return this.bonds("WHERE (a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?)", [x, y, y, x])[0];
  }

  bond(id: string): Bond {
    const b = this.bonds("WHERE id = ?", [id])[0];
    if (!b) throw new NotFoundError(`No bond "${id}"`);
    return b;
  }

  /**
   * Create or replace the bond of two people. Phases are given as seen from `a`; if the stored
   * bond has them the other way round, directions are swapped to match.
   */
  saveBond(raw: BondInput): string {
    const input = BondInputSchema.parse(raw);
    this.requirePerson(input.a, "Bond");
    this.requirePerson(input.b, "Bond");
    if (input.a === input.b) throw new InputError("A bond needs two different people");
    const existing = this.bondOf(input.a, input.b);
    const flip = existing ? existing.a !== input.a : false;
    const swapDir = (d: BondPhase["dir"]): BondPhase["dir"] =>
      !flip || d === "both" ? d : d === "ab" ? "ba" : "ab";
    const swapHolder = (h?: "both" | "a" | "b") => (!flip || !h || h === "both" ? h : h === "a" ? "b" : "a");
    const phases: BondPhase[] = input.phases.map((p) => {
      if (p.layer === "informal" && p.dir !== "both")
        throw new InputError("The informal line has no direction");
      if (p.layer !== "informal" && p.dir === "both")
        throw new InputError("Attitudes and sentiments belong to one side: choose a direction");
      if (p.event) this.h.requireEntry(p.event, "Phase event");
      const holder = swapHolder(p.holder);
      return {
        layer: p.layer,
        dir: swapDir(p.dir),
        ...this.phaseDate(p.from, "Phase date"),
        ...(p.layer === "attitude"
          ? { attitude: p.attitude ?? null }
          : { labels: [...new Set(p.labels ?? [])] }),
        ...(p.layer === "informal" ? { holder: holder ?? "both" } : {}),
        ...opt("event", p.event),
        ...opt("note", p.note?.trim()),
      };
    });
    const cohabitations: Cohabitation[] = input.cohabitations.map((c) => {
      if (c.place) this.h.requireEntry(c.place, "Living-together place");
      const time = this.h.parseTime(c.time, "Living-together dates");
      return {
        ...opt("place", c.place),
        ...opt("note", c.note?.trim()),
        ...(time ? { valid: time.valid, spans: time.spans } : {}),
      };
    });
    const bond: Bond = {
      id: existing?.id ?? ulid().toLowerCase(),
      a: existing?.a ?? input.a,
      b: existing?.b ?? input.b,
      ...opt("note", input.note?.trim()),
      ...opt("twin", input.twin),
      phases,
      cohabitations,
    };
    this.db.transaction(() => {
      if (existing)
        this.db
          .prepare("UPDATE bonds SET note = ?, twin = ? WHERE id = ?")
          .run(bond.note ?? null, bond.twin ?? null, bond.id);
      else this.insertBond(bond);
      this.writeBondLayers(bond);
    })();
    return bond.id;
  }

  deleteBond(id: string): void {
    if (this.db.prepare("DELETE FROM bonds WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No bond "${id}"`);
  }

  /** The bond as editable input, seen from `from` (who becomes `a`). */
  bondInput(b: Bond, from: string): BondInput {
    const flip = b.a !== from;
    const dir = (d: BondPhase["dir"]) => (!flip || d === "both" ? d : d === "ab" ? "ba" : "ab");
    const holder = (h?: "both" | "a" | "b") => (!flip || !h || h === "both" ? h : h === "a" ? "b" : "a");
    return {
      a: flip ? b.b : b.a,
      b: flip ? b.a : b.b,
      ...opt("note", b.note),
      twin: b.twin ?? null,
      phases: b.phases.map((p) => ({
        layer: p.layer,
        dir: dir(p.dir),
        ...opt("from", this.phaseText(p.span, p.at)),
        ...(p.layer === "attitude" ? { attitude: p.attitude ?? null } : { labels: p.labels ?? [] }),
        ...(p.layer === "informal" ? { holder: holder(p.holder) ?? "both" } : {}),
        ...opt("event", p.event),
        ...opt("note", p.note),
      })),
      cohabitations: b.cohabitations.map((c) => ({
        ...opt("time", this.rangeText(c.spans)),
        ...opt("place", c.place),
        ...opt("note", c.note),
      })),
    };
  }

  private roleFrom(id: string, raw: RoleInput): RoleLink {
    const input = RoleInputSchema.parse(raw);
    if (!roleKind(input.kind)) throw new InputError(`Unknown role "${input.kind}"`);
    this.requirePerson(input.holder, "Role");
    this.requirePerson(input.other, "Role");
    if (input.holder === input.other) throw new InputError("A role link needs two different people");
    const time = this.h.parseTime(input.time, "Role dates");
    return {
      id,
      kind: input.kind,
      holder: input.holder,
      other: input.other,
      ...opt("note", input.note?.trim()),
      ...opt("override", input.override && Object.keys(input.override).length ? input.override : null),
      ...(time ? { valid: time.valid, spans: time.spans } : {}),
    };
  }

  createRole(raw: RoleInput): string {
    const r = this.roleFrom(ulid().toLowerCase(), raw);
    this.insertRole(r);
    return r.id;
  }

  updateRole(id: string, raw: RoleInput): void {
    this.role(id);
    const r = this.roleFrom(id, raw);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM role_links WHERE id = ?").run(id);
      this.insertRole(r);
    })();
  }

  role(id: string): RoleLink {
    const r = this.roles("WHERE id = ?", [id])[0];
    if (!r) throw new NotFoundError(`No role link "${id}"`);
    return r;
  }

  deleteRole(id: string): void {
    if (this.db.prepare("DELETE FROM role_links WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No role link "${id}"`);
  }

  roleInput(r: RoleLink): RoleInput {
    return {
      kind: r.kind,
      holder: r.holder,
      other: r.other,
      ...opt("note", r.note),
      ...opt("time", this.rangeText(r.spans)),
      ...opt("override", r.override),
    };
  }

  /* --------------------------- unnamed parents -------------------------- */

  createUnnamed(raw: unknown): string {
    const input = UnnamedInputSchema.parse(raw);
    const id = ulid().toLowerCase();
    this.insertUnnamed({ id, label: input.label, ...opt("gender", input.gender) });
    return id;
  }

  updateUnnamed(id: string, raw: unknown): void {
    const input = UnnamedInputSchema.parse(raw);
    const res = this.db
      .prepare("UPDATE unnamed_parents SET label = ?, gender = ? WHERE id = ?")
      .run(input.label, input.gender ?? null, id);
    if (res.changes === 0) throw new NotFoundError(`No unnamed parent "${id}"`);
  }

  /** The unnamed parent turns out to be a real person: move every link to them. */
  resolveUnnamed(id: string, person: string): void {
    this.requirePerson(person, "Person");
    if (!this.unnamedParents().some((u) => u.id === id)) throw new NotFoundError(`No unnamed parent "${id}"`);
    this.db.transaction(() => {
      this.db
        .prepare("UPDATE parentages SET parent_id = ?, unnamed_id = NULL WHERE unnamed_id = ?")
        .run(person, id);
      this.db.prepare("DELETE FROM parentages WHERE child_id = parent_id").run();
      this.db.prepare("DELETE FROM unnamed_parents WHERE id = ?").run(id);
    })();
  }

  deleteUnnamed(id: string): void {
    if (this.db.prepare("DELETE FROM unnamed_parents WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No unnamed parent "${id}"`);
  }

  /** Make two people siblings with no known parent: they get a shared unnamed parent. */
  addSiblings(x: string, y: string): void {
    this.requirePerson(x, "Sibling");
    this.requirePerson(y, "Sibling");
    if (x === y) throw new InputError("Someone cannot be their own sibling");
    const before = this.data();
    const after = {
      ...before,
      unnamedParents: [...before.unnamedParents],
      parentages: [...before.parentages],
    };
    addSiblings(after, x, y, () => ulid().toLowerCase());
    this.db.transaction(() => {
      for (const u of after.unnamedParents.slice(before.unnamedParents.length)) this.insertUnnamed(u);
      for (const p of after.parentages.slice(before.parentages.length)) this.insertParentage(p);
    })();
  }

  /* ---------------------- hiding, dismissing, choosing ------------------- */

  hiddenKin(person: string): string[] {
    return (
      this.db.prepare("SELECT other_id FROM kin_hidden WHERE person_id = ?").all(person) as {
        other_id: string;
      }[]
    ).map((r) => r.other_id);
  }

  setHidden(person: string, other: string, hidden: boolean): void {
    this.h.requireEntry(person, "Person");
    this.h.requireEntry(other, "Relative");
    if (hidden)
      this.db
        .prepare("INSERT OR IGNORE INTO kin_hidden (person_id, other_id) VALUES (?, ?)")
        .run(person, other);
    else this.db.prepare("DELETE FROM kin_hidden WHERE person_id = ? AND other_id = ?").run(person, other);
  }

  dismissed(entry: string): Set<string> {
    return new Set(
      (
        this.db.prepare("SELECT key FROM dismissed_warnings WHERE entry_id = ?").all(entry) as {
          key: string;
        }[]
      ).map((r) => r.key),
    );
  }

  setDismissed(entry: string, key: string, dismissed: boolean): void {
    this.h.requireEntry(entry, "Entry");
    if (dismissed)
      this.db
        .prepare("INSERT OR IGNORE INTO dismissed_warnings (entry_id, key) VALUES (?, ?)")
        .run(entry, key);
    else this.db.prepare("DELETE FROM dismissed_warnings WHERE entry_id = ? AND key = ?").run(entry, key);
  }

  suggestionChoice(
    x: string,
    y: string,
    kind: "cohabitation" | "neighbour",
  ): "accepted" | "rejected" | undefined {
    const [a, b] = x < y ? [x, y] : [y, x];
    return (
      this.db
        .prepare("SELECT choice FROM suggestion_choices WHERE a_id = ? AND b_id = ? AND kind = ?")
        .get(a, b, kind) as { choice: "accepted" | "rejected" } | undefined
    )?.choice;
  }

  setSuggestionChoice(
    x: string,
    y: string,
    kind: "cohabitation" | "neighbour",
    choice: "accepted" | "rejected" | null,
  ) {
    const [a, b] = x < y ? [x, y] : [y, x];
    if (choice === null)
      this.db
        .prepare("DELETE FROM suggestion_choices WHERE a_id = ? AND b_id = ? AND kind = ?")
        .run(a, b, kind);
    else
      this.db
        .prepare("INSERT OR REPLACE INTO suggestion_choices (a_id, b_id, kind, choice) VALUES (?, ?, ?, ?)")
        .run(a, b, kind, choice);
  }

  /* ------------------------------ sentiments ----------------------------- */

  customSentiments(): string[] {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'sentiment_labels'").get() as
      { value: string } | undefined;
    return row ? (JSON.parse(row.value) as string[]) : [];
  }

  setCustomSentiments(labels: readonly string[]): string[] {
    const clean = [
      ...new Set(
        labels.map((l) => l.trim().toLowerCase()).filter((l) => l && !DEFAULT_SENTIMENT_LABELS.includes(l)),
      ),
    ];
    this.db
      .prepare(
        "INSERT INTO meta (key, value) VALUES ('sentiment_labels', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(JSON.stringify(clean));
    return clean;
  }

  /* ------------------------------ calendars ------------------------------ */

  /** Re-encode dates kept inside phase lists after a calendar change. */
  reencodePhases(fix: (span: DateSpan | null) => DateSpan | null): void {
    const fixPhases = <T extends { at: number | null; span: DateSpan | null }>(list: T[]) =>
      list.map((p) => {
        const span = fix(p.span);
        return { ...p, span, at: span ? span.start : p.at };
      });
    for (const r of this.db.prepare("SELECT id, legitimacy, separation FROM parentages").all() as {
      id: string;
      legitimacy: string;
      separation: string | null;
    }[]) {
      const sep = r.separation ? (JSON.parse(r.separation) as NonNullable<Parentage["separation"]>) : null;
      const fixedSep = sep ? fixPhases([sep])[0] : null;
      this.db
        .prepare("UPDATE parentages SET legitimacy = ?, separation = ? WHERE id = ?")
        .run(
          JSON.stringify(fixPhases(JSON.parse(r.legitimacy) as Parentage["legitimacy"])),
          json(fixedSep),
          r.id,
        );
    }
    for (const r of this.db.prepare("SELECT id, forms FROM partnerships").all() as {
      id: string;
      forms: string;
    }[])
      this.db
        .prepare("UPDATE partnerships SET forms = ? WHERE id = ?")
        .run(JSON.stringify(fixPhases(JSON.parse(r.forms) as Partnership["forms"])), r.id);
    for (const r of this.db.prepare("SELECT id, at, span FROM bond_phases WHERE span IS NOT NULL").all() as {
      id: number;
      at: number | null;
      span: string;
    }[]) {
      const span = fix(parseSpan(r.span));
      this.db
        .prepare("UPDATE bond_phases SET at = ?, span = ? WHERE id = ?")
        .run(span?.start ?? r.at, json(span), r.id);
    }
  }
}
