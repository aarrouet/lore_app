/**
 * Research tags: an entry tagged with another (Catherine de' Medici with Paris), by hand and
 * dated, plus the tags that follow from what is already known (her memberships, her birth and
 * death places, the land she holds). Filters on a place or group find every entry tagged with
 * it or with anything inside it: Paris is in France and in Europe, and in the Kingdom of France
 * while that kingdom rules it.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import { z } from "zod";
import type { RangeSpans, TimeRange } from "@lore/core";
import { InputError } from "../errors.js";

export const ResearchTagInputSchema = z
  .object({
    entry: z.string().min(1),
    target: z.string().min(1),
    /** When it held, e.g. "1533..1589". Empty: always. */
    time: z.string().max(200).optional(),
  })
  .strict();
export type ResearchTagInput = z.input<typeof ResearchTagInputSchema>;

export interface ResearchHelpers {
  requireEntry(id: string, what: string): void;
  parseTime(text: string | undefined, what: string): { valid: TimeRange; spans: RangeSpans } | undefined;
  /** The label of an entry field ("Place of birth"). */
  fieldLabel(key: string): string;
  layerName(id: string): string;
}

export interface TagRow {
  id: string;
  entry_id: string;
  target_id: string;
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}

/** A tag that follows from another link, with what it comes from. */
export interface AutoTag {
  target: string;
  via: string;
  valid_start: number | null;
  valid_end: number | null;
}

const heldAt = (alias: string) =>
  `(${alias}.valid_start IS NULL OR ${alias}.valid_start <= @t) AND (${alias}.valid_end IS NULL OR ${alias}.valid_end > @t)`;

/** Relations that tag their subject with their object: born in Pisa, member of an order. */
export const TAGGING_RELATIONS = [
  "born_in",
  "lives_in",
  "member_of",
  "serves",
  "ruler_of",
  "leader_of",
  "owes_fealty_to",
  "holy_site_of",
  "owns",
] as const;

/**
 * Where automatic tags come from, as SQL giving (entry, target, via, valid_start, valid_end):
 * members of a group or polity, office holders, rulers, entry fields that name an entry, where an
 * event happened, whatever an entry covers or holds on the map, who took part in an event, an
 * event's other places, and relations such as born in, lives in or member of.
 */
const AUTO_SOURCES = [
  `SELECT member_id AS entry, polity_id AS target, 'member (' || standing || ')' AS via, valid_start, valid_end FROM memberships`,
  `SELECT holder_id AS entry, polity_id AS target, office AS via, valid_start, valid_end FROM offices`,
  `SELECT rr.ruler_id AS entry, g.polity_id AS target, 'ruler' AS via, g.valid_start, g.valid_end
     FROM reigns g JOIN reign_rulers rr ON rr.reign_id = g.id`,
  `SELECT entry_id AS entry, json_extract(value, '$.entry') AS target, '@field:' || field AS via, valid_start, valid_end
     FROM field_values WHERE json_valid(value) AND json_extract(value, '$.entry') IS NOT NULL`,
  `SELECT entry_id AS entry, location_id AS target, 'where it happened' AS via, NULL AS valid_start, NULL AS valid_end
     FROM event_details WHERE location_id IS NOT NULL`,
  `SELECT holder_id AS entry, place_id AS target, '@layer:' || layer AS via, valid_start, valid_end FROM coverages`,
  // Who took part in an event is tagged with it; the event with its other places.
  `SELECT entry_id AS entry, event_id AS target, 'took part' || coalesce(' (' || role || ')', '') AS via, NULL AS valid_start, NULL AS valid_end
     FROM event_parts WHERE part = 'participant'`,
  `SELECT event_id AS entry, entry_id AS target, coalesce(role, 'place') AS via, NULL AS valid_start, NULL AS valid_end
     FROM event_parts WHERE part = 'place'`,
  `SELECT r.from_id AS entry, r.to_id AS target, k.forward AS via, r.valid_start, r.valid_end
     FROM relations r JOIN relation_kinds k ON k.id = r.kind WHERE r.kind IN (${TAGGING_RELATIONS.map((k) => `'${k}'`).join(", ")})`,
];
const AUTO = `(${AUTO_SOURCES.join("\n UNION ALL ")})`;

export class ResearchDb {
  constructor(
    private readonly db: Database.Database,
    private readonly h: ResearchHelpers,
  ) {}

  create(raw: ResearchTagInput): string {
    const input = ResearchTagInputSchema.parse(raw);
    this.h.requireEntry(input.entry, "Entry");
    this.h.requireEntry(input.target, "Research tag");
    if (input.entry === input.target) throw new InputError("An entry can't be tagged with itself");
    const t = this.h.parseTime(input.time, "Research tag dates");
    const id = ulid().toLowerCase();
    this.insert({ id, entry: input.entry, target: input.target, ...(t ?? {}) });
    return id;
  }

  update(id: string, raw: ResearchTagInput): void {
    this.row(id);
    const input = ResearchTagInputSchema.parse(raw);
    this.h.requireEntry(input.target, "Research tag");
    if (input.entry === input.target) throw new InputError("An entry can't be tagged with itself");
    const t = this.h.parseTime(input.time, "Research tag dates");
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM research_tags WHERE id = ?").run(id);
      this.insert({ id, entry: input.entry, target: input.target, ...(t ?? {}) });
    })();
  }

  remove(id: string): void {
    this.row(id);
    this.db.prepare("DELETE FROM research_tags WHERE id = ?").run(id);
  }

  insert(tag: { id?: string; entry: string; target: string; valid?: TimeRange; spans?: RangeSpans }): void {
    this.db
      .prepare(
        `INSERT INTO research_tags (id, entry_id, target_id, valid_start, valid_end, start_span, end_span)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        tag.id ?? ulid().toLowerCase(),
        tag.entry,
        tag.target,
        tag.valid?.start ?? null,
        tag.valid?.end ?? null,
        tag.spans?.start ? JSON.stringify(tag.spans.start) : null,
        tag.spans?.end ? JSON.stringify(tag.spans.end) : null,
      );
  }

  private row(id: string): TagRow {
    const r = this.db.prepare("SELECT * FROM research_tags WHERE id = ?").get(id) as TagRow | undefined;
    if (!r) throw new InputError(`No research tag "${id}"`);
    return r;
  }

  /** Tags added by hand to an entry. */
  manual(entry: string): TagRow[] {
    return this.db
      .prepare("SELECT * FROM research_tags WHERE entry_id = ? ORDER BY coalesce(valid_start, -9e18), rowid")
      .all(entry) as TagRow[];
  }

  all(): TagRow[] {
    return this.db.prepare("SELECT * FROM research_tags ORDER BY rowid").all() as TagRow[];
  }

  /** Tags that follow from the entry's other links, with readable reasons. */
  automatic(entry: string): AutoTag[] {
    const rows = this.db
      .prepare(`SELECT target, via, valid_start, valid_end FROM ${AUTO} WHERE entry = ? AND target != entry`)
      .all(entry) as AutoTag[];
    return rows.map((r) => ({ ...r, via: this.reason(r.via) }));
  }

  private reason(via: string): string {
    if (via.startsWith("@field:")) return this.h.fieldLabel(via.slice(7));
    if (via.startsWith("@layer:")) return this.h.layerName(via.slice(7));
    return via;
  }

  /**
   * Everything inside these entries, at `at` when given: the entries themselves, what lies in
   * them (France and Paris in Europe; the houses of a dynasty), the land a polity among them
   * rules, with what lies in that land, and the events that happened there.
   */
  inside(targets: readonly string[], at?: number): Set<string> {
    const all = new Set(targets);
    const children = this.db.prepare(
      `SELECT entry_id AS id FROM placements p WHERE parent_id = @id${at === undefined ? "" : ` AND ${heldAt("p")}`}`,
    );
    const ruled = this.db.prepare(
      `SELECT place_id AS id FROM coverages c WHERE holder_id = @id AND layer = 'control'${at === undefined ? "" : ` AND ${heldAt("c")}`}`,
    );
    // Events count as inside the place where they happened.
    const events = this.db.prepare(
      `SELECT entry_id AS id FROM event_details WHERE location_id = @id
       UNION SELECT event_id FROM event_parts WHERE entry_id = @id AND part = 'place'`,
    );
    const queue = [...targets];
    while (queue.length) {
      const id = queue.pop()!;
      for (const q of [children, ruled, events])
        for (const r of q.all({ id, t: at }) as { id: string }[])
          if (!all.has(r.id)) {
            all.add(r.id);
            queue.push(r.id);
          }
    }
    return all;
  }

  /**
   * Entries that match a filter on these targets (any one of them): those inside one, the
   * polities ruling land inside one, and those tagged, by hand or automatically, with any of
   * these. Tags held at `at` when given.
   */
  matching(targets: readonly string[], at?: number): string[] {
    const within = this.inside(targets, at);
    // The polities ruling land in there count too (Akbar's Mughal Empire for India), but not
    // their other lands: a filter on Europe does not reach the Spanish colonies.
    const rulers = this.db
      .prepare(
        `SELECT DISTINCT holder_id AS id FROM coverages c
         WHERE layer = 'control' AND place_id IN (SELECT value FROM json_each(@places))${at === undefined ? "" : ` AND ${heldAt("c")}`}`,
      )
      .all({ places: JSON.stringify([...within]), t: at }) as { id: string }[];
    for (const r of rulers) within.add(r.id);
    const inside = [...within];
    const when = (alias: string) => (at === undefined ? "" : ` AND ${heldAt(alias)}`);
    const rows = this.db
      .prepare(
        `WITH within(id) AS (SELECT value FROM json_each(@inside))
         SELECT id FROM within
         UNION SELECT r.entry_id FROM research_tags r WHERE r.target_id IN (SELECT id FROM within)${when("r")}
         UNION SELECT a.entry FROM ${AUTO} a WHERE a.target IN (SELECT id FROM within)${when("a")}`,
      )
      .all({ inside: JSON.stringify(inside), t: at }) as { id: string }[];
    return rows.map((r) => r.id);
  }
}
