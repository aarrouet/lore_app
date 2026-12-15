/**
 * Storage of what makes a polity besides its territory: members with standings, reigns,
 * offices and subject links. All SQL for these lives here; WorldDb owns one PolityStore.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  type DateSpan,
  type Membership,
  type Office,
  type PolityData,
  type PolityEntryInfo,
  type PolityIssue,
  type RangeSpans,
  type Reign,
  type SubjectLink,
  type TimeRange,
  checkPolities,
} from "@lore/core";
import { InputError, NotFoundError } from "../errors.js";
import {
  type MembershipInput,
  MembershipInputSchema,
  type OfficeInput,
  OfficeInputSchema,
  type ReignInput,
  ReignInputSchema,
  type SubjectLinkInput,
  SubjectLinkInputSchema,
} from "./polity-input.js";

export interface PolityHelpers {
  parseTime(text: string | undefined, what: string): { valid: TimeRange; spans: RangeSpans } | undefined;
  requireEntry(id: string, what: string): void;
  info(id: string): PolityEntryInfo | undefined;
  typeIsA(type: string, ancestor: string): boolean;
  /** Does a culture or faith member live on the polity's territory during `range`? */
  livesThere(m: Membership, range: TimeRange): boolean | undefined;
}

interface SpannedRow {
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}

const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
const parseSpan = (s: string | null): DateSpan | null => (s ? (JSON.parse(s) as DateSpan) : null);
function rowRange(row: SpannedRow): { valid?: TimeRange; spans?: RangeSpans } {
  if (row.valid_start === null && row.valid_end === null && !row.start_span && !row.end_span) return {};
  return {
    valid: { start: row.valid_start, end: row.valid_end },
    spans: { start: parseSpan(row.start_span), end: parseSpan(row.end_span) },
  };
}
function spanColumns(x: { valid?: TimeRange | undefined; spans?: RangeSpans | undefined }) {
  return {
    valid_start: x.valid?.start ?? null,
    valid_end: x.valid?.end ?? null,
    start_span: json(x.spans?.start),
    end_span: json(x.spans?.end),
  };
}
const ORDER = "ORDER BY coalesce(valid_start, -9e18), rowid";
const newId = () => ulid().toLowerCase();
const noteOf = (n: string | undefined) => (n?.trim() ? { note: n.trim() } : {});

export class PolityStore {
  constructor(
    private readonly db: Database.Database,
    private readonly h: PolityHelpers,
  ) {}

  /** A polity or a group: both have members and offices. */
  private requireBody(id: string, what: string): void {
    this.h.requireEntry(id, what);
    const info = this.h.info(id);
    if (!info || !(this.h.typeIsA(info.type, "polity") || this.h.typeIsA(info.type, "group")))
      throw new InputError(`${what}: ${info?.title ?? id} is not a polity or a group`);
  }

  private requirePolity(id: string, what: string): void {
    this.h.requireEntry(id, what);
    const info = this.h.info(id);
    if (!info || !this.h.typeIsA(info.type, "polity"))
      throw new InputError(
        `${what}: ${info?.title ?? id} is not a polity (a country, a city-state, a tribe...)`,
      );
  }

  private time(text: string | undefined, what: string) {
    const t = this.h.parseTime(text, what);
    return t ? { valid: t.valid, spans: t.spans } : {};
  }

  /* ----------------------------- members ----------------------------- */

  memberships(where = "", params: unknown[] = []): Membership[] {
    return (
      this.db.prepare(`SELECT * FROM memberships ${where} ${ORDER}`).all(...params) as (SpannedRow & {
        id: string;
        polity_id: string;
        member_id: string;
        standing: string;
        note: string | null;
      })[]
    ).map((r) => ({
      id: r.id,
      polity: r.polity_id,
      member: r.member_id,
      standing: r.standing,
      ...(r.note ? { note: r.note } : {}),
      ...rowRange(r),
    }));
  }

  private insertMembership(m: Membership): void {
    this.db
      .prepare(
        `INSERT INTO memberships (id, polity_id, member_id, standing, note, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @polity, @member, @standing, @note, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: m.id,
        polity: m.polity,
        member: m.member,
        standing: m.standing,
        note: m.note ?? null,
        ...spanColumns(m),
      });
  }

  private membershipFromInput(id: string, raw: MembershipInput): Membership {
    const input = MembershipInputSchema.parse(raw);
    this.requireBody(input.polity, "Members");
    this.h.requireEntry(input.member, "Member");
    if (input.member === input.polity) throw new InputError("Nothing can be its own member");
    const body = this.h.info(input.polity);
    const member = this.h.info(input.member);
    if (body && member && this.h.typeIsA(body.type, "group")) {
      const can = ["person", "group", "religion", "species"].some((t) => this.h.typeIsA(member.type, t));
      if (!can)
        throw new InputError(
          `Member: ${member.title} can't belong to a group (only people, groups, faiths and species)`,
        );
    }
    return {
      id,
      polity: input.polity,
      member: input.member,
      standing: input.standing,
      ...noteOf(input.note),
      ...this.time(input.time, "Membership dates"),
    };
  }

  createMembership(raw: MembershipInput): string {
    const id = newId();
    this.db.transaction(() => this.insertMembership(this.membershipFromInput(id, raw)))();
    return id;
  }

  updateMembership(id: string, raw: MembershipInput): void {
    this.one("memberships", id, "membership");
    this.db.transaction(() => {
      const m = this.membershipFromInput(id, raw);
      this.db.prepare("DELETE FROM memberships WHERE id = ?").run(id);
      this.insertMembership(m);
    })();
  }

  /* ------------------------------ reigns ----------------------------- */

  reigns(where = "", params: unknown[] = []): Reign[] {
    const rows = this.db.prepare(`SELECT * FROM reigns ${where} ${ORDER}`).all(...params) as (SpannedRow & {
      id: string;
      polity_id: string;
      title: string | null;
      how: Reign["how"] | null;
      note: string | null;
    })[];
    const rulers = this.db.prepare("SELECT ruler_id FROM reign_rulers WHERE reign_id = ? ORDER BY position");
    return rows.map((r) => ({
      id: r.id,
      polity: r.polity_id,
      rulers: (rulers.all(r.id) as { ruler_id: string }[]).map((x) => x.ruler_id),
      ...(r.title ? { title: r.title } : {}),
      ...(r.how ? { how: r.how } : {}),
      ...(r.note ? { note: r.note } : {}),
      ...rowRange(r),
    }));
  }

  /** Reigns an entry took part in, as ruler or co-ruler. */
  reignsOfRuler(ruler: string): Reign[] {
    return this.reigns("WHERE id IN (SELECT reign_id FROM reign_rulers WHERE ruler_id = ?)", [ruler]);
  }

  private insertReign(r: Reign): void {
    this.db
      .prepare(
        `INSERT INTO reigns (id, polity_id, title, how, note, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @polity, @title, @how, @note, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: r.id,
        polity: r.polity,
        title: r.title ?? null,
        how: r.how ?? null,
        note: r.note ?? null,
        ...spanColumns(r),
      });
    const ins = this.db.prepare("INSERT INTO reign_rulers (reign_id, ruler_id, position) VALUES (?, ?, ?)");
    r.rulers.forEach((ruler, i) => ins.run(r.id, ruler, i));
  }

  private reignFromInput(id: string, raw: ReignInput): Reign {
    const input = ReignInputSchema.parse(raw);
    this.requirePolity(input.polity, "Reign");
    const rulers = [...new Set(input.rulers)];
    for (const r of rulers) {
      this.h.requireEntry(r, "Ruler");
      if (r === input.polity) throw new InputError("A polity cannot rule itself");
    }
    return {
      id,
      polity: input.polity,
      rulers,
      ...(input.title?.trim() ? { title: input.title.trim() } : {}),
      ...(input.how ? { how: input.how } : {}),
      ...noteOf(input.note),
      ...this.time(input.time, "Reign dates"),
    };
  }

  createReign(raw: ReignInput): string {
    const id = newId();
    this.db.transaction(() => this.insertReign(this.reignFromInput(id, raw)))();
    return id;
  }

  updateReign(id: string, raw: ReignInput): void {
    this.one("reigns", id, "reign");
    this.db.transaction(() => {
      const r = this.reignFromInput(id, raw);
      this.db.prepare("DELETE FROM reigns WHERE id = ?").run(id);
      this.insertReign(r);
    })();
  }

  /* ----------------------------- offices ----------------------------- */

  offices(where = "", params: unknown[] = []): Office[] {
    return (
      this.db.prepare(`SELECT * FROM offices ${where} ${ORDER}`).all(...params) as (SpannedRow & {
        id: string;
        polity_id: string;
        office: string;
        holder_id: string;
        note: string | null;
      })[]
    ).map((r) => ({
      id: r.id,
      polity: r.polity_id,
      office: r.office,
      holder: r.holder_id,
      ...(r.note ? { note: r.note } : {}),
      ...rowRange(r),
    }));
  }

  private insertOffice(o: Office): void {
    this.db
      .prepare(
        `INSERT INTO offices (id, polity_id, office, holder_id, note, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @polity, @office, @holder, @note, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: o.id,
        polity: o.polity,
        office: o.office,
        holder: o.holder,
        note: o.note ?? null,
        ...spanColumns(o),
      });
  }

  private officeFromInput(id: string, raw: OfficeInput): Office {
    const input = OfficeInputSchema.parse(raw);
    this.requireBody(input.polity, "Office");
    this.h.requireEntry(input.holder, "Office holder");
    return {
      id,
      polity: input.polity,
      office: input.office,
      holder: input.holder,
      ...noteOf(input.note),
      ...this.time(input.time, "Office dates"),
    };
  }

  createOffice(raw: OfficeInput): string {
    const id = newId();
    this.db.transaction(() => this.insertOffice(this.officeFromInput(id, raw)))();
    return id;
  }

  updateOffice(id: string, raw: OfficeInput): void {
    this.one("offices", id, "office");
    this.db.transaction(() => {
      const o = this.officeFromInput(id, raw);
      this.db.prepare("DELETE FROM offices WHERE id = ?").run(id);
      this.insertOffice(o);
    })();
  }

  /* -------------------------- subject links -------------------------- */

  subjects(where = "", params: unknown[] = []): SubjectLink[] {
    return (
      this.db.prepare(`SELECT * FROM subject_links ${where} ${ORDER}`).all(...params) as (SpannedRow & {
        id: string;
        subject_id: string;
        overlord_id: string;
        kind: SubjectLink["kind"];
        obligation: SubjectLink["obligation"];
        terms: string | null;
        note: string | null;
      })[]
    ).map((r) => ({
      id: r.id,
      subject: r.subject_id,
      overlord: r.overlord_id,
      kind: r.kind,
      obligation: r.obligation,
      ...(r.terms ? { terms: r.terms } : {}),
      ...(r.note ? { note: r.note } : {}),
      ...rowRange(r),
    }));
  }

  private insertSubject(s: SubjectLink): void {
    this.db
      .prepare(
        `INSERT INTO subject_links (id, subject_id, overlord_id, kind, obligation, terms, note, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @subject, @overlord, @kind, @obligation, @terms, @note, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: s.id,
        subject: s.subject,
        overlord: s.overlord,
        kind: s.kind,
        obligation: s.obligation,
        terms: s.terms ?? null,
        note: s.note ?? null,
        ...spanColumns(s),
      });
  }

  private subjectFromInput(id: string, raw: SubjectLinkInput): SubjectLink {
    const input = SubjectLinkInputSchema.parse(raw);
    this.requirePolity(input.subject, "Subject");
    this.requirePolity(input.overlord, "Overlord");
    if (input.subject === input.overlord) throw new InputError("A polity cannot be its own overlord");
    return {
      id,
      subject: input.subject,
      overlord: input.overlord,
      kind: input.kind,
      obligation: input.obligation,
      ...(input.terms?.trim() ? { terms: input.terms.trim() } : {}),
      ...noteOf(input.note),
      ...this.time(input.time, "Subject link dates"),
    };
  }

  createSubject(raw: SubjectLinkInput): string {
    const id = newId();
    this.db.transaction(() => this.insertSubject(this.subjectFromInput(id, raw)))();
    return id;
  }

  updateSubject(id: string, raw: SubjectLinkInput): void {
    this.one("subject_links", id, "subject link");
    this.db.transaction(() => {
      const s = this.subjectFromInput(id, raw);
      this.db.prepare("DELETE FROM subject_links WHERE id = ?").run(id);
      this.insertSubject(s);
    })();
  }

  /* ------------------------------ shared ----------------------------- */

  private one(table: string, id: string, what: string): void {
    if (!this.db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id))
      throw new NotFoundError(`No ${what} "${id}"`);
  }

  /** Remove a membership, reign, office or subject link. */
  remove(table: "memberships" | "reigns" | "offices" | "subject_links", id: string): void {
    const res = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    if (res.changes === 0) throw new NotFoundError(`Nothing to remove with id "${id}"`);
  }

  /** Everything concerning one entry, from either side. */
  dataOf(entry: string): PolityData {
    return {
      memberships: this.memberships("WHERE polity_id = ? OR member_id = ?", [entry, entry]),
      reigns: [
        ...this.reigns("WHERE polity_id = ?", [entry]),
        ...this.reigns(
          "WHERE polity_id <> ? AND id IN (SELECT reign_id FROM reign_rulers WHERE ruler_id = ?)",
          [entry, entry],
        ),
      ],
      offices: this.offices("WHERE polity_id = ? OR holder_id = ?", [entry, entry]),
      subjects: this.subjects("WHERE subject_id = ? OR overlord_id = ?", [entry, entry]),
    };
  }

  data(): PolityData {
    return {
      memberships: this.memberships(),
      reigns: this.reigns(),
      offices: this.offices(),
      subjects: this.subjects(),
    };
  }

  /** Fill from exported or fixture data. */
  insertAll(data: PolityData): void {
    for (const m of data.memberships) this.insertMembership(m);
    for (const r of data.reigns) this.insertReign(r);
    for (const o of data.offices) this.insertOffice(o);
    for (const s of data.subjects) this.insertSubject(s);
  }

  /** Insert rows as they are (used when older data is converted). */
  addReign(r: Omit<Reign, "id">): string {
    const id = newId();
    this.insertReign({ ...r, id });
    return id;
  }
  addSubject(s: Omit<SubjectLink, "id">): string {
    const id = newId();
    this.insertSubject({ ...s, id });
    return id;
  }

  /** Problems with polity data, for the whole world or the rows of one entry. Warnings only. */
  issues(entry?: string): PolityIssue[] {
    const data = entry === undefined ? this.data() : this.dataOf(entry);
    // Cycles need every link to be seen.
    if (entry !== undefined) data.subjects = this.subjects();
    const issues = checkPolities(
      data,
      (id) => this.h.info(id),
      (t, a) => this.h.typeIsA(t, a),
      (m, range) => this.h.livesThere(m, range),
    );
    if (entry === undefined) return issues;
    const mine = new Set([...data.memberships, ...data.reigns, ...data.offices].map((x) => x.id));
    const links = new Set(
      data.subjects.filter((s) => s.subject === entry || s.overlord === entry).map((s) => s.id),
    );
    return issues.filter(
      (i) => mine.has(i.row) || links.has(i.row) || (i.code === "subject-cycle" && i.polity === entry),
    );
  }
}
