/**
 * What an event is made of beyond its dates: who took part (with a role, a side and what came of
 * it for them), its other places (theatre, origin, route...), the things and ideas it created,
 * destroyed or found, its named sides, and the dated changes it explains (a border moved, a
 * reign begun). The changes keep their own dates: the event only says why.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import { z } from "zod";
import {
  EVENT_CHANGE_KINDS,
  EVENT_PARTS,
  type EventChange,
  type EventDetail,
  type EventPart,
  type EventSide,
} from "@lore/core";
import { InputError } from "../errors.js";

const text = z.string().trim().max(200);

export const EventPartInputSchema = z
  .object({
    entry: z.string().min(1),
    part: z.enum(EVENT_PARTS).default("participant"),
    role: text.optional(),
    side: text.optional(),
    outcome: text.optional(),
    note: z.string().max(4000).optional(),
  })
  .strict();
export type EventPartInput = z.input<typeof EventPartInputSchema>;

export const EventSidesInputSchema = z
  .object({
    sides: z
      .array(
        z
          .object({
            name: text.min(1),
            result: text.optional(),
            forces: z.number().int().nonnegative().optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

export const EventChangeInputSchema = z
  .object({ kind: z.enum(EVENT_CHANGE_KINDS), row: z.string().min(1) })
  .strict();

export interface EventsHelpers {
  requireEntry(id: string, what: string): void;
  isEvent(id: string): boolean;
  isA(id: string, type: string): boolean;
  title(id: string): string;
}

export interface PartRow {
  id: string;
  event_id: string;
  entry_id: string;
  part: EventPart["part"];
  role: string | null;
  side: string | null;
  outcome: string | null;
  note: string | null;
}

/** Where each kind of change lives: its table, and the row id column. */
const CHANGE_TABLES: Record<string, string> = {
  coverage: "coverages",
  reign: "reigns",
  office: "offices",
  membership: "memberships",
  pick: "picks",
  start: "entries",
  end: "entries",
};

export class EventsDb {
  constructor(
    private readonly db: Database.Database,
    private readonly h: EventsHelpers,
  ) {}

  private requireEvent(id: string): void {
    this.h.requireEntry(id, "Event");
    if (!this.h.isEvent(id)) throw new InputError(`${this.h.title(id)} is not an event`);
  }

  private check(event: string, input: z.output<typeof EventPartInputSchema>): void {
    this.h.requireEntry(input.entry, "Entry");
    if (input.entry === event) throw new InputError("An event can't take part in itself");
    if (input.part === "place" && !this.h.isA(input.entry, "place"))
      throw new InputError(`${this.h.title(input.entry)} is not a place`);
    if (input.part === "thing" && !this.h.isA(input.entry, "thing") && !this.h.isA(input.entry, "idea"))
      throw new InputError(`${this.h.title(input.entry)} is not a thing or an idea`);
  }

  addPart(event: string, raw: EventPartInput): string {
    this.requireEvent(event);
    const input = EventPartInputSchema.parse(raw);
    this.check(event, input);
    const id = ulid().toLowerCase();
    this.insertPart(event, { id, ...input });
    return id;
  }

  updatePart(id: string, raw: EventPartInput): void {
    const row = this.part(id);
    const input = EventPartInputSchema.parse(raw);
    this.check(row.event_id, input);
    this.db
      .prepare(
        "UPDATE event_parts SET entry_id = ?, part = ?, role = ?, side = ?, outcome = ?, note = ? WHERE id = ?",
      )
      .run(
        input.entry,
        input.part,
        input.role || null,
        input.side || null,
        input.outcome || null,
        input.note || null,
        id,
      );
  }

  removePart(id: string): void {
    this.part(id);
    this.db.prepare("DELETE FROM event_parts WHERE id = ?").run(id);
  }

  part(id: string): PartRow {
    const r = this.db.prepare("SELECT * FROM event_parts WHERE id = ?").get(id) as PartRow | undefined;
    if (!r) throw new InputError(`No such participant or place "${id}"`);
    return r;
  }

  private insertPart(event: string, p: EventPart): void {
    const sort = (
      this.db
        .prepare("SELECT coalesce(max(sort), -1) + 1 AS n FROM event_parts WHERE event_id = ?")
        .get(event) as {
        n: number;
      }
    ).n;
    this.db
      .prepare(
        `INSERT INTO event_parts (id, event_id, entry_id, part, role, side, outcome, note, sort)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        p.id ?? ulid().toLowerCase(),
        event,
        p.entry,
        p.part,
        p.role || null,
        p.side || null,
        p.outcome || null,
        p.note || null,
        sort,
      );
  }

  /** An event's participants, places and things, in the order they were added. */
  parts(event: string): PartRow[] {
    return this.db
      .prepare("SELECT * FROM event_parts WHERE event_id = ? ORDER BY sort, rowid")
      .all(event) as PartRow[];
  }

  /** Every event this entry took part in or was a place or thing of. */
  partsOf(entry: string): PartRow[] {
    return this.db
      .prepare("SELECT * FROM event_parts WHERE entry_id = ? ORDER BY rowid")
      .all(entry) as PartRow[];
  }

  sides(event: string): EventSide[] {
    return (
      this.db.prepare("SELECT * FROM event_sides WHERE event_id = ? ORDER BY sort").all(event) as {
        name: string;
        result: string | null;
        forces: number | null;
      }[]
    ).map((s) => ({
      name: s.name,
      ...(s.result ? { result: s.result } : {}),
      ...(s.forces !== null ? { forces: s.forces } : {}),
    }));
  }

  /**
   * Names an event's sides, replacing the old ones. Participants on a side that is renamed in
   * place follow it; those on a side that is gone keep no side.
   */
  setSides(event: string, raw: unknown): void {
    this.requireEvent(event);
    const { sides } = EventSidesInputSchema.parse(raw);
    const names = sides.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) throw new InputError("Two sides have the same name");
    const before = this.sides(event).map((s) => s.name);
    this.db.transaction(() => {
      before.forEach((old, i) => {
        const now = sides[i]?.name;
        if (now && now !== old && !before.includes(now))
          this.db
            .prepare("UPDATE event_parts SET side = ? WHERE event_id = ? AND side = ?")
            .run(now, event, old);
      });
      this.db.prepare("DELETE FROM event_sides WHERE event_id = ?").run(event);
      sides.forEach((s, i) => this.insertSide(event, s, i));
      const kept = sides.map((s) => s.name);
      this.db
        .prepare(
          `UPDATE event_parts SET side = NULL WHERE event_id = ? AND side IS NOT NULL AND side NOT IN (SELECT value FROM json_each(?))`,
        )
        .run(event, JSON.stringify(kept));
    })();
  }

  private insertSide(event: string, s: EventSide, sort: number): void {
    this.db
      .prepare("INSERT INTO event_sides (event_id, name, result, forces, sort) VALUES (?, ?, ?, ?, ?)")
      .run(event, s.name, s.result || null, s.forces ?? null, sort);
  }

  /** The changes an event explains. */
  changes(event: string): EventChange[] {
    return (
      this.db
        .prepare("SELECT kind, row_id FROM event_changes WHERE event_id = ? ORDER BY rowid")
        .all(event) as {
        kind: EventChange["kind"];
        row_id: string;
      }[]
    ).map((r) => ({ kind: r.kind, row: r.row_id }));
  }

  /** The event that explains a change, if one does. */
  causeOf(kind: string, row: string): string | undefined {
    return (
      this.db.prepare("SELECT event_id FROM event_changes WHERE kind = ? AND row_id = ?").get(kind, row) as
        { event_id: string } | undefined
    )?.event_id;
  }

  /** Says this event explains a change; a change has one cause, so any other link goes. */
  linkChange(event: string, raw: unknown): void {
    this.requireEvent(event);
    const c = EventChangeInputSchema.parse(raw);
    const table = CHANGE_TABLES[c.kind]!;
    if (!this.db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(c.row))
      throw new InputError(`No such ${c.kind === "start" || c.kind === "end" ? "entry" : c.kind} "${c.row}"`);
    this.db
      .prepare(
        `INSERT INTO event_changes (event_id, kind, row_id) VALUES (?, ?, ?)
         ON CONFLICT(kind, row_id) DO UPDATE SET event_id = excluded.event_id`,
      )
      .run(event, c.kind, c.row);
  }

  unlinkChange(event: string, raw: unknown): void {
    const c = EventChangeInputSchema.parse(raw);
    this.db
      .prepare("DELETE FROM event_changes WHERE event_id = ? AND kind = ? AND row_id = ?")
      .run(event, c.kind, c.row);
  }

  /** Changes whose row is gone (a reign deleted) no longer count. */
  pruneChanges(): void {
    for (const [kind, table] of Object.entries(CHANGE_TABLES))
      this.db
        .prepare(`DELETE FROM event_changes WHERE kind = ? AND row_id NOT IN (SELECT id FROM ${table})`)
        .run(kind);
  }

  /** Writes an imported event's parts, sides and changes. */
  insertDetail(d: EventDetail): void {
    for (const p of d.parts) this.insertPart(d.entry, p);
    d.sides.forEach((s, i) => this.insertSide(d.entry, s, i));
    const ins = this.db.prepare(
      "INSERT OR IGNORE INTO event_changes (event_id, kind, row_id) VALUES (?, ?, ?)",
    );
    for (const c of d.changes) ins.run(d.entry, c.kind, c.row);
  }

  /** Parts, sides and changes for an export, by event. */
  data(event: string): Pick<EventDetail, "parts" | "sides" | "changes"> {
    return {
      parts: this.parts(event).map((r) => ({
        id: r.id,
        entry: r.entry_id,
        part: r.part,
        ...(r.role ? { role: r.role } : {}),
        ...(r.side ? { side: r.side } : {}),
        ...(r.outcome ? { outcome: r.outcome } : {}),
        ...(r.note ? { note: r.note } : {}),
      })),
      sides: this.sides(event),
      changes: this.changes(event),
    };
  }

  /** Events with parts, sides or changes (some may have no location or parent). */
  eventIds(): string[] {
    return (
      this.db
        .prepare(
          `SELECT event_id AS id FROM event_parts UNION SELECT event_id FROM event_sides
           UNION SELECT event_id FROM event_changes ORDER BY id`,
        )
        .all() as { id: string }[]
    ).map((r) => r.id);
  }

  /**
   * "Took part in" relations from before become participants of their event, with their role;
   * the relation kind goes. Does nothing once done.
   */
  convertParticipations(): void {
    const kind = this.db.prepare("SELECT 1 FROM relation_kinds WHERE id = 'participated_in'").get();
    if (!kind) return;
    this.db.transaction(() => {
      const rows = this.db
        .prepare(
          "SELECT id, from_id, to_id, role, note FROM relations WHERE kind = 'participated_in' ORDER BY rowid",
        )
        .all() as { id: string; from_id: string; to_id: string; role: string | null; note: string | null }[];
      for (const r of rows) {
        // Usually the participant points at the event; a reversed one is read the other way.
        const [who, event] = this.h.isEvent(r.to_id) ? [r.from_id, r.to_id] : [r.to_id, r.from_id];
        if (!this.h.isEvent(event)) continue;
        this.insertPart(event, {
          id: r.id,
          entry: who,
          part: "participant",
          ...(r.role ? { role: r.role } : {}),
          ...(r.note ? { note: r.note } : {}),
        });
      }
      this.db.prepare("DELETE FROM relations WHERE kind = 'participated_in'").run();
      this.db.prepare("DELETE FROM relation_kinds WHERE id = 'participated_in'").run();
    })();
  }
}
