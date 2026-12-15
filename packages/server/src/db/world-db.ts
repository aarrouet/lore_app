/**
 * Access to one world's SQLite database. All SQL for a world lives here, so
 * moving to PostgreSQL later means rewriting this file, not the routes.
 */
import Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  BY_TYPE,
  IMPORTANCE_MAX,
  SCALE_RENAMES,
  SCALE_SLOTS,
  fromStars,
  KIND_PATHS,
  type Calendar,
  CalendarSchema,
  type CompiledCalendar,
  type DateSpan,
  type DateTextContext,
  type Entry,
  type EntryType,
  type FieldDef,
  type FieldValue,
  type RangeSpans,
  type Persistence,
  type RelationHolding,
  type RelationKind,
  type TimeRange,
  type Transition,
  type TransitionIssue,
  TRANSITION_RULES,
  type WorldData,
  WorldDataSchema,
  compileCalendar,
  extractMentions,
  extractText,
  fieldsForType,
  isValidAt,
  needsStartDate,
  parseRange,
  rangeToText,
  reencodeSpan,
  relationRange,
  checkTransition,
  spanFromParts,
  toCalendarDate,
  lineageOf,
  type EndKind,
  type StartKind,
  PERSON_RELATION_KINDS,
  boundsProblem,
  convertPersonRelations,
  defaultEndKind,
  DEFAULT_LAYERS,
  DEFAULT_TYPES,
  DEFAULT_FIELDS,
  DEFAULT_RELATION_KINDS,
  DEFAULT_BLOCKS,
  DEFAULT_PRESETS,
  DEFAULT_SLOTS,
  PEOPLE_BLOCKS,
  PEOPLE_FIELDS,
  PEOPLE_PRESETS,
  PEOPLE_SLOTS,
  PERSON_SLOT_UPGRADES,
  FORM_PARENTS,
  PLACE_BLOCKS,
  PLACE_FIELDS,
  PLACE_PRESETS,
  PLACE_SLOTS,
  PLACE_TYPE_DEFAULTS,
  LEGACY_TYPES,
  GROUP_BLOCKS,
  GROUP_FIELDS,
  GROUP_PRESETS,
  GROUP_SLOTS,
  GROUP_TYPE_KINDS,
  EVENT_BLOCKS,
  EVENT_FIELDS,
  EVENT_PRESETS,
  EVENT_SLOTS,
  type EventDetail,
  guessEventKind,
  HOLDINGS_LAYER,
  kindPicks,
  kindBlocks,
  type Membership,
  coverageRange,
  memberKind,
} from "@lore/core";
import { PeopleStore } from "./people-db.js";

/** Blocks added to the starting library after it first shipped (besides the new slots' own). */
const NEW_TENETS = [
  "tenet-sacraments",
  "tenet-sacred-law",
  "tenet-meditation",
  "tenet-sabbath",
  "tenet-messianism",
  "tenet-esotericism",
  "tenet-sacred-fire",
  "tenet-harmony",
  "tenet-divination",
  "tenet-equality",
  "clergy-none",
];
import { TerritoryStore } from "./territory-db.js";
import { PolityStore } from "./polity-db.js";
import { BlockStore } from "./blocks-db.js";
import { InputError, NotFoundError } from "../errors.js";
import {
  type EntryCreate,
  type EntryPatch,
  type EntryState,
  type RelationInput,
  type TransitionInput,
  TransitionInputSchema,
} from "./input.js";
import { ResearchDb } from "./research-db.js";
import { EventsDb } from "./events-db.js";
import { SPANNED_TABLES, WORLD_MIGRATIONS, migrate } from "./schema.js";

/** SQL condition "row is valid at @t" for a table alias. */
export const validAt = (alias: string) =>
  `(${alias}.valid_start IS NULL OR ${alias}.valid_start <= @t) AND (${alias}.valid_end IS NULL OR ${alias}.valid_end > @t)`;

/** SQL condition: the entry with this alias exists at @t. */
export const existsAt = (alias: string) =>
  `(${alias}.time_start IS NULL OR ${alias}.time_start <= @t) AND (${alias}.time_end IS NULL OR ${alias}.time_end > @t)`;

interface EntryRow {
  id: string;
  type: string;
  title: string;
  summary: string;
  body: string | null;
  body_text: string;
  level: number;
  status: string;
  time_start: number | null;
  time_end: number | null;
  time_start_span: string | null;
  time_end_span: string | null;
  start_kind: StartKind;
  end_kind: EndKind;
  created_at: string;
  updated_at: string;
}

interface SpannedRow {
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}

export interface EntrySummary {
  id: string;
  type: string;
  title: string;
  summary: string;
  importance: number;
  status: string;
}

export interface SearchHit extends EntrySummary {
  snippet: string;
}

export interface RevisionInfo {
  id: number;
  at: string;
}

const now = () => new Date().toISOString();
const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
const parseSpan = (s: string | null): DateSpan | null => (s ? (JSON.parse(s) as DateSpan) : null);

function spanColumns(valid?: TimeRange, spans?: RangeSpans) {
  return {
    valid_start: valid?.start ?? null,
    valid_end: valid?.end ?? null,
    start_span: json(spans?.start),
    end_span: json(spans?.end),
  };
}

function rowColumns(row: SpannedRow) {
  return {
    valid_start: row.valid_start,
    valid_end: row.valid_end,
    start_span: row.start_span,
    end_span: row.end_span,
  };
}

function rowRange(row: SpannedRow): { valid?: TimeRange; spans?: RangeSpans } {
  if (row.valid_start === null && row.valid_end === null && !row.start_span && !row.end_span) return {};
  return {
    valid: { start: row.valid_start, end: row.valid_end },
    spans: { start: parseSpan(row.start_span), end: parseSpan(row.end_span) },
  };
}

export class WorldDb {
  readonly db: Database.Database;
  private calendarCache: {
    defs: Calendar[];
    compiled: Map<string, CompiledCalendar>;
    ctx: DateTextContext;
  } | null = null;
  private typeCache: EntryType[] | null = null;
  /** Family, partners, bonds and roles between people. */
  readonly people: PeopleStore;
  /** Layers, zones and coverages: what covers each place. */
  readonly territory: TerritoryStore;
  /** Members, reigns, offices and subject links of polities. */
  readonly polity: PolityStore;
  /** The block library and the dated picks entries make from it. */
  readonly blocks: BlockStore;
  /** Research tags: entries tagged with places, groups or any other entry. */
  readonly research: ResearchDb;
  readonly events: EventsDb;

  private constructor(db: Database.Database) {
    this.db = db;
    this.people = new PeopleStore(db, {
      parseTime: (text, what) => this.parseTime(text, what),
      dateContext: () => this.dateContext(),
      requireEntry: (id, what) => this.requireEntry(id, what),
      isPerson: (id) => this.isPerson(id),
      title: (id) => this.titles([id]).get(id) ?? id,
    });
    this.territory = new TerritoryStore(db, {
      parseTime: (text, what) => this.parseTime(text, what),
      requireEntry: (id, what) => this.requireEntry(id, what),
      info: (id) => this.entryInfo(id),
      typeIsA: (type, ancestor) => this.typeIsA(type, ancestor),
      entryIsA: (id, ancestor) => this.entryIsA(id, ancestor),
      controlledAt: (place, t) => this.controlledAt(place, t),
      createPlace: ({ type, kind, title, parent, time }) => {
        const inherited = time ?? this.entryState(parent).time;
        return this.createEntry({
          type,
          ...(kind ? { kind } : {}),
          title,
          parents: [{ parent }],
          ...(inherited.trim() ? { time: inherited } : { startKind: "beginning" }),
        });
      },
    });
    this.polity = new PolityStore(db, {
      parseTime: (text, what) => this.parseTime(text, what),
      requireEntry: (id, what) => this.requireEntry(id, what),
      info: (id) => this.entryInfo(id),
      typeIsA: (type, ancestor) => this.typeIsA(type, ancestor),
      livesThere: (m, range) => this.livesThere(m, range),
    });
    this.blocks = new BlockStore(db, {
      parseTime: (text, what) => this.parseTime(text, what),
      requireEntry: (id, what) => this.requireEntry(id, what),
      info: (id) => this.entryInfo(id),
      typeIsA: (type, ancestor) => this.typeIsA(type, ancestor),
      coversPlaceType: (entry, types, range) => this.coversPlaceType(entry, types, range),
      ruleBroken: (entry, rule, range) => this.ruleBroken(entry, rule, range),
    });
    this.research = new ResearchDb(db, {
      parseTime: (text, what) => this.parseTime(text, what),
      requireEntry: (id, what) => this.requireEntry(id, what),
      fieldLabel: (key) => this.fieldDefs().find((f) => f.key === key)?.label ?? key,
      layerName: (id) => this.layerName(id),
    });
    this.events = new EventsDb(db, {
      requireEntry: (id, what) => this.requireEntry(id, what),
      isEvent: (id) => this.typeIsA(this.entryInfo(id)?.type ?? "", "event"),
      isA: (id, type) => this.entryIsA(id, type),
      title: (id) => this.entryInfo(id)?.title ?? id,
    });
  }

  /**
   * What breaks a block's rule for an entry during a range, checked against the rest of the
   * world: a vow of celibacy and a spouse, a Ruler calling with no reign or office.
   */
  ruleBroken(entry: string, rule: string, range: TimeRange): string | undefined {
    const lo = range.start ?? -Infinity;
    const hi = range.end ?? Infinity;
    const overlaps = (r: { start: number | null; end: number | null } | undefined) =>
      (r?.start ?? -Infinity) < hi && lo < (r?.end ?? Infinity);
    const rows = (sql: string) =>
      (
        this.db.prepare(sql).all(entry) as {
          valid_start: number | null;
          valid_end: number | null;
          other?: string;
        }[]
      ).filter((r) => overlaps({ start: r.valid_start, end: r.valid_end }));
    if (rule === "no-spouse") {
      const partners = this.people
        .partnerships("WHERE a_id = ? OR b_id = ?", [entry, entry])
        .filter((p) => p.forms.some((f) => f.value !== "betrothed" && f.value !== "separated"))
        .filter((p) => overlaps(p.valid));
      if (!partners.length) return undefined;
      const other = partners[0]!.a === entry ? partners[0]!.b : partners[0]!.a;
      return `has a partner (${this.entryInfo(other)?.title ?? other}) at the same time`;
    }
    if (rule === "needs-reign") {
      const held = [
        ...rows(
          `SELECT r.valid_start, r.valid_end FROM reigns r JOIN reign_rulers x ON x.reign_id = r.id WHERE x.ruler_id = ?`,
        ),
        ...rows("SELECT valid_start, valid_end FROM offices WHERE holder_id = ?"),
      ];
      return held.length ? undefined : "holds no reign or office during these dates";
    }
    if (rule === "form-parent" || rule === "needs-water") {
      const life = this.entryInfo(entry)?.time;
      const t = [range.start, life?.start, range.end !== null ? range.end - 1 : null, 0].find(
        (x): x is number => x !== null && x !== undefined && Number.isFinite(x),
      )!;
      const chain = this.breadcrumbAt(entry, t);
      const parentId = chain.length > 1 ? chain[chain.length - 2] : undefined;
      const form = this.formAt(entry, t);
      const name = (b: string) => this.blocks.blocks().find((x) => x.id === b)?.name ?? b;
      if (rule === "form-parent") {
        const allowed = FORM_PARENTS[form];
        if (!parentId || !allowed?.length || !this.typeIsA(this.entryInfo(parentId)?.type ?? "", "place"))
          return undefined;
        const pf = this.formAt(parentId, t);
        if (!pf || allowed.includes(pf)) return undefined;
        const list = allowed.map(name);
        const or = list.length > 1 ? `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}` : list[0];
        return `a ${name(form)} usually sits inside a ${or}; ${this.entryInfo(parentId)?.title ?? parentId} is a ${name(pf)}`;
      }
      const watery = (id: string) => ["form-waterbody", "form-mobile"].includes(this.formAt(id, t));
      const coast = (id: string) =>
        this.blocks
          .picks("WHERE entry_id = ? AND block = 'terrain-coast'", [id])
          .some((p) => isValidAt(p.valid, t));
      const near = [
        ...chain,
        ...this.childrenAt(entry, t).map((c) => c.id),
        ...(parentId ? this.childrenAt(parentId, t).map((c) => c.id) : []),
      ];
      return near.some((id) => watery(id) || coast(id))
        ? undefined
        : "no sea, lake, river or coast here or next to it";
    }
    return undefined;
  }

  /** Type, title and lifetime of an entry, for the territory and polity checks. */
  entryInfo(id: string): { type: string; title: string; time: TimeRange } | undefined {
    const row = this.db
      .prepare("SELECT type, title, time_start, time_end FROM entries WHERE id = ?")
      .get(id) as
      { type: string; title: string; time_start: number | null; time_end: number | null } | undefined;
    return row && { type: row.type, title: row.title, time: { start: row.time_start, end: row.time_end } };
  }

  /**
   * Does a culture or faith with a standing in a polity cover any place the polity controls,
   * at some moment of `range`? The same place, or one inside the other, counts.
   */
  livesThere(m: Membership, range: TimeRange): boolean | undefined {
    // Only a polity has land of its own to live on.
    if (!this.typeIsA(this.entryInfo(m.polity)?.type ?? "", "polity")) return undefined;
    const member = this.entryInfo(m.member);
    if (!member) return undefined;
    const kind = memberKind(member.type, (_t, a) => this.entryIsA(m.member, a));
    if (kind !== "culture" && kind !== "faith") return undefined;
    const life = (id: string) => this.entryInfo(id)?.time;
    const ranged = (where: string, id: string) =>
      this.territory
        .coverages(where, [id])
        .map((c) => ({ c, r: coverageRange(c, life(c.place), life(c.holder)).range }));
    const held = ranged("WHERE holder_id = ? AND layer = 'control'", m.polity);
    const lives = ranged("WHERE holder_id = ?", m.member);
    const lo = range.start ?? -Infinity;
    const hi = range.end ?? Infinity;
    for (const p of held)
      for (const x of lives) {
        const from = Math.max(lo, p.r.start ?? -Infinity, x.r.start ?? -Infinity);
        const to = Math.min(hi, p.r.end ?? Infinity, x.r.end ?? Infinity);
        if (from >= to) continue;
        const at = Number.isFinite(from) ? from : Number.isFinite(to) ? to - 1 : 0;
        if (
          p.c.place === x.c.place ||
          this.breadcrumbAt(x.c.place, at).includes(p.c.place) ||
          this.breadcrumbAt(p.c.place, at).includes(x.c.place)
        )
          return true;
      }
    return false;
  }

  /** Does an entry cover a place of one of these types (or holding one) during the range? */
  coversPlaceType(entry: string, placeTypes: string[], range: TimeRange): boolean {
    const lo = range.start ?? -Infinity;
    const hi = range.end ?? Infinity;
    const life = (id: string) => this.entryInfo(id)?.time;
    // A place counts when it holds one of the blocks (a coast, a waterbody), or has the type.
    const kinds = kindBlocks(placeTypes);
    const holds = this.db.prepare(
      `SELECT 1 FROM picks WHERE entry_id = ? AND block IN (${kinds.map(() => "?").join(", ") || "NULL"})`,
    );
    const fits = (id: string) => {
      const info = this.entryInfo(id);
      return (
        !!info &&
        (placeTypes.some((t) => this.types().some((x) => x.id === t) && this.typeIsA(info.type, t)) ||
          !!holds.get(id, ...kinds))
      );
    };
    const inside = this.db.prepare("SELECT DISTINCT entry_id FROM placements WHERE parent_id = ?");
    const below = (id: string, depth: number): boolean =>
      depth < 6 &&
      (inside.all(id) as { entry_id: string }[]).some(
        (r) => fits(r.entry_id) || below(r.entry_id, depth + 1),
      );
    return this.territory.coverages("WHERE holder_id = ?", [entry]).some((c) => {
      const r = coverageRange(c, life(c.place), life(c.holder)).range;
      if (!((r.start ?? -Infinity) < hi && lo < (r.end ?? Infinity))) return false;
      return fits(c.place) || below(c.place, 0);
    });
  }

  static open(file: string): WorldDb {
    const db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    migrate(db, WORLD_MIGRATIONS);
    const w = new WorldDb(db);
    w.convertPersonRelations();
    w.upgradeTerritory();
    w.upgradePolities();
    w.upgradeBlocks();
    w.retireLegacyTypes();
    w.upgradeEvents();
    w.syncFieldDefs();
    return w;
  }

  /**
   * Older worlds kept countries in the place tree ("State" was a kind of place) and said who
   * held a place with "controls" relations. Places are geography only now: countries become
   * polities, leave the place tree, and what they held becomes coverages on the control layer.
   * Also gives a world the new entry types and, once, the default layers. Does nothing when
   * there is nothing left to convert.
   */
  private upgradeTerritory(): void {
    // A brand-new file waits for importData, which brings its own types and layers.
    if (!this.types().length) return;
    this.db.transaction(() => {
      // New types (polities, natural places, cultures...), with parents before children.
      const have = new Set(this.types().map((t) => t.id));
      const insType = this.db.prepare(
        "INSERT INTO entry_types (id, name, family, parent) VALUES (?, ?, ?, ?)",
      );
      for (let added = true; added;) {
        added = false;
        for (const t of DEFAULT_TYPES) {
          if (have.has(t.id) || (t.parent && !have.has(t.parent))) continue;
          insType.run(t.id, t.name, t.family, t.parent ?? null);
          have.add(t.id);
          added = true;
        }
      }
      const state = this.db.prepare("SELECT family FROM entry_types WHERE id = 'state'").get() as
        { family: string } | undefined;
      if (state && state.family !== "polity")
        this.db
          .prepare(
            "UPDATE entry_types SET family = 'polity', parent = 'polity', name = CASE name WHEN 'State' THEN 'Country' ELSE name END WHERE id = 'state'",
          )
          .run();
      this.db
        .prepare(
          `UPDATE entry_types SET family = 'polity' WHERE family <> 'polity' AND id IN (
             WITH RECURSIVE d(id) AS (SELECT 'polity' UNION SELECT t.id FROM entry_types t JOIN d ON t.parent = d.id)
             SELECT id FROM d)`,
        )
        .run();
      // A country's fields (capital, government, state religion) now belong to every polity.
      this.db
        .prepare(
          `UPDATE field_defs SET type = 'polity' WHERE type = 'state' AND key IN ('capital', 'government', 'religion')
           AND NOT EXISTS (SELECT 1 FROM field_defs f WHERE f.type = 'polity' AND f.key = field_defs.key)`,
        )
        .run();
      this.typeCache = null;

      if (this.getMeta("layers-seeded") === undefined) {
        this.territory.addLayers(DEFAULT_LAYERS);
        this.setMeta("layers-seeded", "1");
      }
      if (this.getMeta("holdings-layer") === undefined) {
        this.territory.addLayers([HOLDINGS_LAYER]);
        this.setMeta("holdings-layer", "1");
      }

      const polityTypes = this.typeAndDescendants("polity");
      const placeTypes = this.typeAndDescendants("place");
      const inList = (xs: string[]) => xs.map((x) => `'${x.replace(/'/g, "''")}'`).join(", ") || "''";
      const isPolity = `(SELECT type FROM entries WHERE id = %s) IN (${inList(polityTypes)})`;
      const isPlace = `(SELECT type FROM entries WHERE id = %s) IN (${inList(placeTypes)})`;
      const hasControl = this.territory.layers().some((l) => l.id === "control");
      type Row = SpannedRow & { id: number; entry_id: string; parent_id: string };
      const polityPlacements = this.db
        .prepare(`SELECT * FROM placements p WHERE ${isPolity.replace("%s", "p.entry_id")} ORDER BY id`)
        .all() as Row[];
      const insideA = this.db
        .prepare(`SELECT * FROM placements p WHERE ${isPolity.replace("%s", "p.parent_id")} ORDER BY id`)
        .all() as Row[];
      for (const c of insideA) {
        const childIsPolity = polityPlacements.some((p) => p.id === c.id);
        if (childIsPolity) {
          // A polity inside a polity: keep it as "controls" between the two.
          this.db
            .prepare(
              `INSERT INTO relations (id, kind, from_id, to_id, valid_start, valid_end, start_span, end_span)
               SELECT @id, 'controls', @from, @to, @valid_start, @valid_end, @start_span, @end_span
               WHERE EXISTS (SELECT 1 FROM relation_kinds WHERE id = 'controls')`,
            )
            .run({ id: ulid().toLowerCase(), from: c.parent_id, to: c.entry_id, ...rowColumns(c) });
          continue;
        }
        // A place inside a polity: move it to where the polity sat, and say the polity held it.
        const at = c.valid_start ?? Number.MIN_SAFE_INTEGER;
        const own = polityPlacements.filter((p) => p.entry_id === c.parent_id);
        const geo =
          own.find((p) => isValidAt({ start: p.valid_start, end: p.valid_end }, at)) ?? own[0] ?? undefined;
        if (geo) this.db.prepare("UPDATE placements SET parent_id = ? WHERE id = ?").run(geo.parent_id, c.id);
        else this.db.prepare("DELETE FROM placements WHERE id = ?").run(c.id);
        if (hasControl && this.typeIsA(this.entryRow(c.entry_id).type, "place"))
          this.territory.addCoverage({
            layer: "control",
            place: c.entry_id,
            holder: c.parent_id,
            strength: "direct",
            certainty: "certain",
            ...rowRange(c),
          });
      }
      for (const p of polityPlacements) this.db.prepare("DELETE FROM placements WHERE id = ?").run(p.id);

      if (!hasControl) return;
      const controls = this.db
        .prepare(
          `SELECT * FROM relations r WHERE r.kind = 'controls' AND ${isPolity.replace("%s", "r.from_id")}
           AND ${isPlace.replace("%s", "r.to_id")} ORDER BY rowid`,
        )
        .all() as (SpannedRow & { id: string; from_id: string; to_id: string; note: string | null })[];
      for (const r of controls) {
        this.territory.addCoverage({
          layer: "control",
          place: r.to_id,
          holder: r.from_id,
          strength: "direct",
          certainty: "certain",
          ...(r.note ? { note: r.note } : {}),
          ...rowRange(r),
        });
        this.db.prepare("DELETE FROM relations WHERE id = ?").run(r.id);
      }
    })();
    this.typeCache = null;
  }

  /**
   * Older worlds said who ruled a polity with "ruler of" relations, and put one polity under
   * another with "controls". Those become reigns and subject links (vassal). Also gives the
   * world, once, the new polity and faction fields (seat, ruling class, goal...).
   */
  private upgradePolities(): void {
    if (!this.types().length) return;
    this.db.transaction(() => {
      if (this.getMeta("polity-fields-added") === undefined) {
        const types = new Set(this.types().map((t) => t.id));
        const ins = this.db.prepare(
          `INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const f of DEFAULT_FIELDS)
          if ((f.type === "polity" || f.type === "faction") && types.has(f.type))
            ins.run(f.type, f.key, f.label, f.kind, f.timeVarying ? 1 : 0, json(f.options), f.sort);
        this.setMeta("polity-fields-added", "1");
      }
      const polities = this.typeAndDescendants("polity");
      const inList = polities.map((x) => `'${x.replace(/'/g, "''")}'`).join(", ") || "''";
      const isPolity = (col: string) => `(SELECT type FROM entries WHERE id = ${col}) IN (${inList})`;
      type Row = SpannedRow & {
        id: string;
        from_id: string;
        to_id: string;
        role: string | null;
        note: string | null;
      };
      const rulers = this.db
        .prepare(
          `SELECT * FROM relations r WHERE r.kind = 'ruler_of' AND ${isPolity("r.to_id")} ORDER BY rowid`,
        )
        .all() as Row[];
      for (const r of rulers) {
        this.polity.addReign({
          polity: r.to_id,
          rulers: [r.from_id],
          ...(r.role ? { title: r.role } : {}),
          ...(r.note ? { note: r.note } : {}),
          ...rowRange(r),
        });
        this.db.prepare("DELETE FROM relations WHERE id = ?").run(r.id);
      }
      const controls = this.db
        .prepare(
          `SELECT * FROM relations r WHERE r.kind = 'controls' AND ${isPolity("r.from_id")} AND ${isPolity("r.to_id")} ORDER BY rowid`,
        )
        .all() as Row[];
      for (const r of controls) {
        this.polity.addSubject({
          subject: r.to_id,
          overlord: r.from_id,
          kind: "vassal",
          obligation: "normal",
          ...(r.note ? { note: r.note } : {}),
          ...rowRange(r),
        });
        this.db.prepare("DELETE FROM relations WHERE id = ?").run(r.id);
      }
    })();
  }

  /**
   * Gives a world, once, the starting block library (traditions, tenets, doctrines, laws,
   * traits, government options) and the polity field that links a government type.
   */
  private upgradeBlocks(): void {
    if (!this.types().length) return;
    this.db.transaction(() => {
      if (this.getMeta("blocks-seeded") === undefined) {
        this.blocks.addLibrary({
          slots: [...DEFAULT_SLOTS],
          blocks: [...DEFAULT_BLOCKS],
          presets: [...DEFAULT_PRESETS],
        });
        this.setMeta("blocks-seeded", "1");
      }
      if (this.getMeta("faith-governance-blocks") === undefined) {
        // Organisation and clergy slots, ten more tenets; head of faith and clergy move to Governance.
        const slotIds = ["faith-organisation", "clergy-appointment"];
        const tenets = new Set(NEW_TENETS);
        this.blocks.addLibrary({
          slots: DEFAULT_SLOTS.filter((x) => slotIds.includes(x.id)),
          blocks: DEFAULT_BLOCKS.filter((b) => slotIds.includes(b.slot) || tenets.has(b.id)),
          presets: [],
        });
        this.db
          .prepare(
            "UPDATE slots SET grp = 'Governance' WHERE id IN ('head-of-faith', 'clergy') AND grp = 'Doctrines'",
          )
          .run();
        this.setMeta("faith-governance-blocks", "1");
      }
      if (this.getMeta("government-field-added") === undefined) {
        const f = DEFAULT_FIELDS.find((x) => x.key === "government_type");
        if (f && this.types().some((t) => t.id === f.type))
          this.db
            .prepare(
              "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort) VALUES (?, ?, ?, ?, ?, ?, ?)",
            )
            .run(f.type, f.key, f.label, f.kind, f.timeVarying ? 1 : 0, null, f.sort);
        this.setMeta("government-field-added", "1");
      }
      if (this.getMeta("people-banks") === undefined) {
        this.upgradePeopleBanks();
        this.setMeta("people-banks", "1");
      }
      if (this.getMeta("place-banks") === undefined) {
        if (this.types().some((t) => t.id === "place")) {
          this.blocks.addLibrary({
            slots: [...PLACE_SLOTS],
            blocks: [...PLACE_BLOCKS],
            presets: [...PLACE_PRESETS],
          });
          const insField = this.db.prepare(
            "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort, when_blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          );
          for (const f of PLACE_FIELDS)
            insField.run(
              f.type,
              f.key,
              f.label,
              f.kind,
              f.timeVarying ? 1 : 0,
              null,
              f.sort,
              JSON.stringify(f.when ?? []),
            );
        }
        // Places with no form get the one their type proposes.
        this.assignPlaceDefaults();
        this.setMeta("place-banks", "1");
      }
      if (this.getMeta("group-banks") === undefined) {
        if (this.types().some((t) => t.id === "group")) {
          this.blocks.addLibrary({
            slots: [...GROUP_SLOTS],
            blocks: [...GROUP_BLOCKS],
            presets: [...GROUP_PRESETS],
          });
          const insField = this.db.prepare(
            "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort, when_blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          );
          for (const f of GROUP_FIELDS.filter(
            (x) => !["within", "goal", "leader", "target", "result"].includes(x.key),
          ))
            insField.run(
              f.type,
              f.key,
              f.label,
              f.kind,
              f.timeVarying ? 1 : 0,
              f.options ? JSON.stringify(f.options) : null,
              f.sort,
              JSON.stringify(f.when ?? []),
            );
          const insKind = this.db.prepare(
            "INSERT OR IGNORE INTO relation_kinds (id, forward, reverse, category, symmetric, persistence) VALUES (?, ?, ?, ?, ?, ?)",
          );
          for (const k of DEFAULT_RELATION_KINDS.filter((x) =>
            [
              "patron_of",
              "front_for",
              "recruits_from",
              "persecutes",
              "infiltrated",
              "owes_fealty_to",
            ].includes(x.id),
          ))
            insKind.run(k.id, k.forward, k.reverse, k.category, k.symmetric ? 1 : 0, k.persistence);
          this.assignGroupKinds();
        }
        this.setMeta("group-banks", "1");
      }
      // Religion families and faiths come with upgradeTerritory (every missing default type);
      // here the faith fields and the "holy site of" relation kind.
      if (this.getMeta("faith-fields-added") === undefined) {
        const insField = this.db.prepare(
          "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort) VALUES (?, ?, ?, ?, ?, ?, ?)",
        );
        if (this.types().some((t) => t.id === "religion"))
          for (const f of DEFAULT_FIELDS.filter((x) => x.type === "religion"))
            insField.run(f.type, f.key, f.label, f.kind, f.timeVarying ? 1 : 0, null, f.sort);
        const k = DEFAULT_RELATION_KINDS.find((x) => x.id === "holy_site_of");
        if (k)
          this.db
            .prepare(
              "INSERT OR IGNORE INTO relation_kinds (id, forward, reverse, category, symmetric, persistence) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .run(k.id, k.forward, k.reverse, k.category, k.symmetric ? 1 : 0, k.persistence);
        this.setMeta("faith-fields-added", "1");
      }
      if (this.getMeta("event-banks") === undefined) {
        if (this.types().some((t) => t.id === "event")) {
          this.blocks.addLibrary({
            slots: [...EVENT_SLOTS],
            blocks: [...EVENT_BLOCKS],
            presets: [...EVENT_PRESETS],
          });
          const insField = this.db.prepare(
            "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort, when_blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          );
          for (const f of EVENT_FIELDS)
            insField.run(f.type, f.key, f.label, f.kind, 0, null, f.sort, JSON.stringify(f.when ?? []));
          const insKind = this.db.prepare(
            "INSERT OR IGNORE INTO relation_kinds (id, forward, reverse, category, symmetric, persistence) VALUES (?, ?, ?, ?, ?, ?)",
          );
          for (const k of DEFAULT_RELATION_KINDS.filter((x) =>
            ["led_to", "answered", "ended", "commemorates"].includes(x.id),
          ))
            insKind.run(k.id, k.forward, k.reverse, k.category, k.symmetric ? 1 : 0, k.persistence);
        }
        this.setMeta("event-banks", "1");
      }
      if (this.getMeta("scale-banks") === undefined) {
        this.upgradeScaleBanks();
        this.setMeta("scale-banks", "1");
      }
    })();
  }

  /**
   * Notability (people and places) and Reach (groups) move onto the ten importance levels: the
   * new levels join the library, picks of the old blocks move to the level each became, and the
   * old blocks go.
   */
  private upgradeScaleBanks(): void {
    const slots = new Set(this.blocks.slots().map((x) => x.id));
    const scale = DEFAULT_BLOCKS.filter((b) => b.slot in SCALE_SLOTS && slots.has(b.slot));
    if (!scale.length) return;
    this.blocks.addLibrary({ slots: [], blocks: scale, presets: [] });
    const setBlock = this.db.prepare("UPDATE blocks SET name = ?, meaning = ?, sort = ? WHERE id = ?");
    scale.forEach((b, i) => setBlock.run(b.name, b.meaning, i, b.id));
    for (const [from, to] of Object.entries(SCALE_RENAMES)) {
      if (!scale.some((b) => b.id === to)) continue;
      this.db.prepare("UPDATE picks SET block = ? WHERE block = ?").run(to, from);
      this.db.prepare("DELETE FROM blocks WHERE id = ?").run(from);
      const presets = this.db
        .prepare("SELECT id, blocks FROM presets WHERE blocks LIKE ?")
        .all(`%"${from}"%`) as { id: string; blocks: string }[];
      for (const p of presets)
        this.db
          .prepare("UPDATE presets SET blocks = ? WHERE id = ?")
          .run(JSON.stringify((JSON.parse(p.blocks) as string[]).map((x) => (x === from ? to : x))), p.id);
    }
  }

  /**
   * People banks, once: natures, callings and the banks of standing, mind, body, skill, the
   * supernatural, renown and callings; the fields natures and callings open; the old person
   * slots move into their families. Gods get the Divine nature, and the old "Cause of death"
   * field becomes a pick in the bank of the same name.
   */
  private upgradePeopleBanks(): void {
    if (!this.types().some((t) => t.id === "person")) return;
    this.blocks.addLibrary({
      slots: [...PEOPLE_SLOTS],
      blocks: [...PEOPLE_BLOCKS],
      presets: [...PEOPLE_PRESETS],
    });
    const renamed: Record<string, string> = { congenital: "Congenital" };
    const upd = this.db.prepare(
      `UPDATE slots SET grp = @grp, sort = @sort, levels = @levels,
       name = CASE WHEN name = @oldName THEN @name ELSE name END WHERE id = @id AND grp = @from`,
    );
    for (const u of PERSON_SLOT_UPGRADES)
      upd.run({
        id: u.id,
        from: u.from,
        grp: u.to.group,
        sort: u.to.sort,
        levels: JSON.stringify(u.to.levels ?? []),
        name: u.to.name,
        oldName: renamed[u.id] ?? u.to.name,
      });
    const insField = this.db.prepare(
      "INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort, when_blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const f of PEOPLE_FIELDS)
      insField.run(
        f.type,
        f.key,
        f.label,
        f.kind,
        f.timeVarying ? 1 : 0,
        null,
        f.sort,
        JSON.stringify(f.when ?? []),
      );
    const blockIds = new Set(this.blocks.blocks().map((b) => b.id));
    const insPick = this.db.prepare(
      "INSERT INTO picks (id, entry_id, slot, block, note) VALUES (?, ?, ?, ?, ?)",
    );
    // Gods are Divine.
    if (blockIds.has("nature-divine") && this.types().some((t) => t.id === "deity")) {
      const gods = this.db
        .prepare(
          `SELECT id FROM entries WHERE type IN (${this.typeAndDescendants("deity")
            .map(() => "?")
            .join(", ")})
           AND NOT EXISTS (SELECT 1 FROM picks p WHERE p.entry_id = entries.id AND p.slot = 'nature')`,
        )
        .all(...this.typeAndDescendants("deity")) as { id: string }[];
      for (const g of gods) insPick.run(ulid().toLowerCase(), g.id, "nature", "nature-divine", null);
    }
    // Cause of death: from a field to a bank.
    const causes: Record<string, [string, string | null]> = {
      Natural: ["death-old-age", null],
      Illness: ["death-illness", null],
      Killed: ["death-battle", "Killed"],
      Executed: ["death-execution", null],
      Accident: ["death-accident", null],
      Suicide: ["death-suicide", null],
      Sacrificed: ["death-sacrifice", null],
      Unknown: ["death-unknown", null],
      Other: ["death-unknown", "Other"],
    };
    const values = this.db
      .prepare("SELECT id, entry_id, value FROM field_values WHERE field = 'death_cause'")
      .all() as { id: number; entry_id: string; value: string }[];
    for (const v of values) {
      const text = JSON.parse(v.value) as unknown;
      const [block, note] = (typeof text === "string" && causes[text]) || ["death-unknown", String(text)];
      if (blockIds.has(block)) insPick.run(ulid().toLowerCase(), v.entry_id, "death-cause", block, note);
    }
    if (blockIds.has("death-unknown")) {
      this.db.prepare("DELETE FROM field_values WHERE field = 'death_cause'").run();
      this.db.prepare("DELETE FROM field_defs WHERE key = 'death_cause' AND type = 'person'").run();
    }
  }

  /** Is this entry a person (any type of the person family: character, deity...)? */
  isPerson(id: string): boolean {
    const row = this.db.prepare("SELECT type FROM entries WHERE id = ?").get(id) as
      { type: string } | undefined;
    return !!row && this.types().find((t) => t.id === row.type)?.family === "person";
  }

  /**
   * Older worlds stored family and friendships as generic relations (parent of, spouse of,
   * friend of...). Between two people, those become parentages, partnerships, bond phases and
   * role links. Runs on open; does nothing once converted.
   */
  private convertPersonRelations(): void {
    const kinds = PERSON_RELATION_KINDS as readonly string[];
    const rows = this.db
      .prepare(`SELECT * FROM relations WHERE kind IN (${kinds.map(() => "?").join(", ")}) ORDER BY rowid`)
      .all(...kinds) as (SpannedRow & {
      id: string;
      kind: string;
      from_id: string;
      to_id: string;
      role: string | null;
      note: string | null;
    })[];
    const relations = rows
      .filter((r) => this.isPerson(r.from_id) && this.isPerson(r.to_id))
      .map((r) => ({
        id: r.id,
        kind: r.kind,
        from: r.from_id,
        to: r.to_id,
        ...(r.role ? { role: r.role } : {}),
        ...(r.note ? { note: r.note } : {}),
        ...rowRange(r),
      }));
    if (!relations.length) return;
    const { people } = convertPersonRelations(
      relations,
      () => true,
      () => ulid().toLowerCase(),
      this.people.data(),
    );
    this.db.transaction(() => {
      const del = this.db.prepare("DELETE FROM relations WHERE id = ?");
      for (const r of relations) del.run(r.id);
      this.people.clearAll();
      this.people.insertAll(people);
    })();
  }

  close(): void {
    this.db.close();
  }

  /* ------------------------------ meta ------------------------------ */

  getMeta(key: string): string | undefined {
    return (this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined)
      ?.value;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  }

  get name(): string {
    return this.getMeta("name") ?? "Untitled world";
  }

  /* ---------------------------- importing --------------------------- */

  /** Fill an empty database from WorldData (a template, a fixture world or an export). */
  importData(input: WorldData): void {
    const data = WorldDataSchema.parse(input);
    const standard = data.calendars.filter((c) => c.isStandard);
    if (standard.length !== 1)
      throw new InputError(`A world needs exactly one standard calendar, found ${standard.length}`);
    const count = (this.db.prepare("SELECT count(*) AS n FROM entries").get() as { n: number }).n;
    if (count > 0) throw new InputError("This world already has entries");

    const tx = this.db.transaction(() => {
      this.setMeta("name", data.name);
      const insCal = this.db.prepare("INSERT INTO calendars (id, definition, sort) VALUES (?, ?, ?)");
      data.calendars.forEach((c, i) => insCal.run(c.id, JSON.stringify(c), i));

      const insType = this.db.prepare(
        "INSERT INTO entry_types (id, name, family, parent) VALUES (?, ?, ?, ?)",
      );
      // Parents first so the foreign key holds.
      const pending = [...data.types];
      const done = new Set<string>();
      while (pending.length) {
        const idx = pending.findIndex((t) => !t.parent || done.has(t.parent));
        if (idx === -1) throw new InputError("Entry types have a missing or circular parent");
        const [t] = pending.splice(idx, 1) as [EntryType];
        insType.run(t.id, t.name, t.family, t.parent ?? null);
        done.add(t.id);
      }
      const insField = this.db.prepare(
        "INSERT INTO field_defs (type, key, label, kind, time_varying, options, sort, when_blocks, targets, prefer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const f of data.fields)
        insField.run(
          f.type,
          f.key,
          f.label,
          f.kind,
          f.timeVarying ? 1 : 0,
          json(f.options),
          f.sort,
          JSON.stringify(f.when ?? []),
          JSON.stringify(f.targets ?? []),
          JSON.stringify(f.prefer ?? []),
        );
      const insKind = this.db.prepare(
        "INSERT INTO relation_kinds (id, forward, reverse, category, symmetric, persistence) VALUES (?, ?, ?, ?, ?, ?)",
      );
      for (const k of data.relationKinds)
        insKind.run(k.id, k.forward, k.reverse, k.category, k.symmetric ? 1 : 0, k.persistence);

      const insEntry = this.db.prepare(`INSERT INTO entries
        (id, type, title, summary, body, body_text, level, status, time_start, time_end, time_start_span, time_end_span, start_kind, end_kind, created_at, updated_at)
        VALUES (@id, @type, @title, @summary, @body, @body_text, @importance, @status, @time_start, @time_end, @time_start_span, @time_end_span, @start_kind, @end_kind, @at, @at)`);
      const at = now();
      for (const e of data.entries) {
        insEntry.run({
          id: e.id,
          type: e.type,
          title: e.title,
          summary: e.summary,
          body: json(e.body),
          body_text: extractText(e.body),
          // Exports from before the ten-level scale carry 1-5 stars.
          importance: data.importanceScale === IMPORTANCE_MAX ? e.importance : fromStars(e.importance),
          status: e.status,
          time_start: e.time?.start ?? null,
          time_end: e.time?.end ?? null,
          time_start_span: json(e.timeStart),
          time_end_span: json(e.timeEnd),
          start_kind: e.startKind ?? "date",
          end_kind: e.endKind ?? defaultEndKind(e.time?.end != null),
          at,
        });
        this.insertAliases(e.id, e.aliases);
        this.insertTags(e.id, e.tags);
      }
      const insValue = this.db
        .prepare(`INSERT INTO field_values (entry_id, field, value, valid_start, valid_end, start_span, end_span)
        VALUES (@entry, @field, @value, @valid_start, @valid_end, @start_span, @end_span)`);
      for (const v of data.fieldValues) {
        insValue.run({
          entry: v.entry,
          field: v.field,
          value: JSON.stringify(v.value),
          ...spanColumns(v.valid, v.spans),
        });
      }
      const insRel = this.db
        .prepare(`INSERT INTO relations (id, kind, from_id, to_id, role, note, valid_start, valid_end, start_span, end_span)
        VALUES (@id, @kind, @from, @to, @role, @note, @valid_start, @valid_end, @start_span, @end_span)`);
      const family = new Map(data.types.map((t) => [t.id, t.family]));
      const personIds = new Set(data.entries.filter((e) => family.get(e.type) === "person").map((e) => e.id));
      const converted = convertPersonRelations(
        data.relations,
        (id) => personIds.has(id),
        () => ulid().toLowerCase(),
        data.people,
      );
      for (const r of converted.kept) {
        insRel.run({
          id: r.id,
          kind: r.kind,
          from: r.from,
          to: r.to,
          role: r.role ?? null,
          note: r.note ?? null,
          ...spanColumns(r.valid, r.spans),
        });
      }
      const insPlace = this.db
        .prepare(`INSERT INTO placements (entry_id, parent_id, valid_start, valid_end, start_span, end_span)
        VALUES (@entry, @parent, @valid_start, @valid_end, @start_span, @end_span)`);
      for (const p of data.placements)
        insPlace.run({ entry: p.entry, parent: p.parent, ...spanColumns(p.valid, p.spans) });
      const insEvent = this.db.prepare(
        "INSERT INTO event_details (entry_id, location_id, parent_event_id) VALUES (?, ?, ?)",
      );
      for (const d of data.events) {
        if (d.location || d.parent) insEvent.run(d.entry, d.location ?? null, d.parent ?? null);
        this.events.insertDetail(d);
      }
      for (const r of data.researchTags) this.research.insert(r);
      for (const t of data.transitions) this.insertTransition(t);
      this.people.insertAll(converted.people);
      this.territory.insertAll(data.territory);
      if (data.territory.layers.length) this.setMeta("layers-seeded", "1");
      this.polity.insertAll(data.polity);
      this.setMeta("polity-fields-added", "1");
      this.blocks.insertAll(data.blocks);
      if (data.blocks.slots.length) {
        this.setMeta("blocks-seeded", "1");
        this.setMeta("faith-governance-blocks", "1");
      }
      if (data.blocks.slots.some((x) => x.id === "nature")) this.setMeta("people-banks", "1");
      this.setMeta("government-field-added", "1");
      this.setMeta("faith-fields-added", "1");
      for (const e of data.entries) {
        this.writeMentions(e.id, e.body);
        this.refreshSearch(e.id);
      }
    });
    tx();
    this.calendarCache = null;
    this.typeCache = null;
    // Exports from before polities and coverages are brought up to date.
    this.upgradeTerritory();
    this.upgradePolities();
    this.upgradeBlocks();
    // Imported places with no form get the one their type proposes; old types are retired.
    this.db.transaction(() => {
      this.assignPlaceDefaults();
      this.assignGroupKinds();
    })();
    this.retireLegacyTypes();
    this.upgradeEvents();
    this.syncFieldDefs();
    // Every imported entry starts with one version, so later edits can be undone back to it.
    const insRev = this.db.prepare("INSERT INTO revisions (entry_id, at, snapshot) VALUES (?, ?, ?)");
    this.db.transaction(() => {
      const at = now();
      for (const e of data.entries) insRev.run(e.id, at, JSON.stringify(this.entryState(e.id)));
    })();
  }

  /** Everything in the world, in the same shape importData accepts. */
  exportData(): WorldData {
    const entries: Entry[] = (this.db.prepare("SELECT * FROM entries ORDER BY id").all() as EntryRow[]).map(
      (row) => this.rowToEntry(row),
    );
    const spanned = <T extends SpannedRow>(sql: string) => this.db.prepare(sql).all() as T[];
    return WorldDataSchema.parse({
      name: this.name,
      importanceScale: IMPORTANCE_MAX,
      calendars: this.calendars(),
      types: this.types(),
      relationKinds: this.relationKinds(),
      fields: this.fieldDefs(),
      fieldValues: spanned<SpannedRow & { entry_id: string; field: string; value: string }>(
        "SELECT * FROM field_values ORDER BY id",
      ).map((r) => ({
        entry: r.entry_id,
        field: r.field,
        value: JSON.parse(r.value) as FieldValue,
        ...rowRange(r),
      })),
      entries,
      relations: spanned<
        SpannedRow & {
          id: string;
          kind: string;
          from_id: string;
          to_id: string;
          role: string | null;
          note: string | null;
        }
      >("SELECT * FROM relations ORDER BY rowid").map((r) => ({
        id: r.id,
        kind: r.kind,
        from: r.from_id,
        to: r.to_id,
        ...(r.role ? { role: r.role } : {}),
        ...(r.note ? { note: r.note } : {}),
        ...rowRange(r),
      })),
      placements: spanned<SpannedRow & { entry_id: string; parent_id: string }>(
        "SELECT * FROM placements ORDER BY id",
      ).map((r) => ({ entry: r.entry_id, parent: r.parent_id, ...rowRange(r) })),
      researchTags: spanned<SpannedRow & { id: string; entry_id: string; target_id: string }>(
        "SELECT * FROM research_tags ORDER BY rowid",
      ).map((r) => ({ id: r.id, entry: r.entry_id, target: r.target_id, ...rowRange(r) })),
      events: this.eventData(),
      transitions: this.transitions(),
      people: this.people.data(),
      territory: this.territory.data(),
      polity: this.polity.data(),
      blocks: this.blocks.data(),
    });
  }

  /* ---------------------------- calendars --------------------------- */

  private loadCalendars() {
    if (!this.calendarCache) {
      const defs = (
        this.db.prepare("SELECT definition FROM calendars ORDER BY sort, id").all() as {
          definition: string;
        }[]
      ).map((r) => CalendarSchema.parse(JSON.parse(r.definition)));
      const compiled = new Map(defs.map((d) => [d.id, compileCalendar(d)]));
      const standard = defs.find((d) => d.isStandard);
      if (!standard) throw new Error("World has no standard calendar");
      this.calendarCache = { defs, compiled, ctx: { calendars: compiled, defaultCalendarId: standard.id } };
    }
    return this.calendarCache;
  }

  calendars(): Calendar[] {
    return this.loadCalendars().defs;
  }

  dateContext(): DateTextContext {
    return this.loadCalendars().ctx;
  }

  standardCalendar(): CompiledCalendar {
    const { compiled, ctx } = this.loadCalendars();
    return compiled.get(ctx.defaultCalendarId) as CompiledCalendar;
  }

  /**
   * Add or replace a calendar. With "keep-labels", every date typed in this
   * calendar is recomputed from its typed parts so it reads the same.
   */
  saveCalendar(input: unknown, mode: "keep-moments" | "keep-labels"): { reencoded: number } {
    const parsed = CalendarSchema.safeParse(input);
    if (!parsed.success)
      throw new InputError(`Invalid calendar: ${parsed.error.issues[0]?.message ?? "unknown error"}`);
    const def = parsed.data;
    let compiled: CompiledCalendar;
    try {
      compiled = compileCalendar(def);
    } catch (err) {
      throw new InputError((err as Error).message);
    }
    const existing = this.calendars().find((c) => c.id === def.id);
    if (existing && existing.isStandard !== def.isStandard)
      throw new InputError("The standard calendar cannot be changed to another one");
    if (!existing && def.isStandard) throw new InputError("A world has exactly one standard calendar");

    let reencoded = 0;
    const tx = this.db.transaction(() => {
      if (existing)
        this.db.prepare("UPDATE calendars SET definition = ? WHERE id = ?").run(JSON.stringify(def), def.id);
      else {
        const sort = (
          this.db.prepare("SELECT coalesce(max(sort), 0) + 1 AS s FROM calendars").get() as { s: number }
        ).s;
        this.db
          .prepare("INSERT INTO calendars (id, definition, sort) VALUES (?, ?, ?)")
          .run(def.id, JSON.stringify(def), sort);
      }
      if (!existing || mode === "keep-moments") return;
      const fix = (span: DateSpan | null): DateSpan | null => {
        if (!span || span.calendarId !== def.id) return span;
        reencoded++;
        try {
          return reencodeSpan(span, compiled);
        } catch {
          throw new InputError(
            `A date typed as ${JSON.stringify(span.entered)} no longer exists in this calendar`,
          );
        }
      };
      const rows = this.db
        .prepare(
          "SELECT id, time_start_span, time_end_span FROM entries WHERE time_start_span IS NOT NULL OR time_end_span IS NOT NULL",
        )
        .all() as { id: string; time_start_span: string | null; time_end_span: string | null }[];
      const upd = this.db.prepare(
        "UPDATE entries SET time_start = ?, time_end = ?, time_start_span = ?, time_end_span = ? WHERE id = ?",
      );
      for (const r of rows) {
        const s = fix(parseSpan(r.time_start_span));
        const e = fix(parseSpan(r.time_end_span));
        upd.run(s?.start ?? null, e?.end ?? null, json(s), json(e), r.id);
      }
      for (const table of SPANNED_TABLES) {
        const list = this.db
          .prepare(
            `SELECT rowid AS rid, start_span, end_span FROM ${table} WHERE start_span IS NOT NULL OR end_span IS NOT NULL`,
          )
          .all() as { rid: number; start_span: string | null; end_span: string | null }[];
        const u = this.db.prepare(
          `UPDATE ${table} SET valid_start = ?, valid_end = ?, start_span = ?, end_span = ? WHERE rowid = ?`,
        );
        for (const r of list) {
          const s = fix(parseSpan(r.start_span));
          const e = fix(parseSpan(r.end_span));
          u.run(s?.start ?? null, e?.end ?? null, json(s), json(e), r.rid);
        }
      }
      this.people.reencodePhases(fix);
    });
    tx();
    this.calendarCache = null;
    return { reencoded };
  }

  /* ------------------------- types and kinds ------------------------ */

  types(): EntryType[] {
    if (!this.typeCache) {
      this.typeCache = (
        this.db.prepare("SELECT id, name, family, parent FROM entry_types ORDER BY rowid").all() as {
          id: string;
          name: string;
          family: EntryType["family"];
          parent: string | null;
        }[]
      ).map((t) =>
        t.parent
          ? { id: t.id, name: t.name, family: t.family, parent: t.parent }
          : { id: t.id, name: t.name, family: t.family },
      );
    }
    return this.typeCache;
  }

  /** The type and all its sub-types. */
  typeAndDescendants(type: string): string[] {
    const types = this.types();
    const out = [type];
    for (let i = 0; i < out.length; i++) for (const t of types) if (t.parent === out[i]) out.push(t.id);
    return out;
  }

  typeIsA(type: string, ancestor: string): boolean {
    const parent = new Map(this.types().map((t) => [t.id, t.parent]));
    for (let t: string | undefined = type; t !== undefined; t = parent.get(t))
      if (t === ancestor) return true;
    return false;
  }

  fieldDefs(): FieldDef[] {
    return (
      this.db.prepare("SELECT * FROM field_defs ORDER BY type, sort").all() as {
        type: string;
        key: string;
        label: string;
        kind: FieldDef["kind"];
        time_varying: number;
        options: string | null;
        sort: number;
        when_blocks: string;
        targets: string;
        prefer: string;
      }[]
    ).map((r) => {
      const when = JSON.parse(r.when_blocks) as string[];
      const targets = JSON.parse(r.targets) as string[];
      const prefer = JSON.parse(r.prefer) as string[];
      return {
        type: r.type,
        key: r.key,
        label: r.label,
        kind: r.kind,
        timeVarying: r.time_varying === 1,
        sort: r.sort,
        ...(r.options ? { options: JSON.parse(r.options) as string[] } : {}),
        ...(when.length ? { when } : {}),
        ...(targets.length ? { targets } : {}),
        ...(prefer.length ? { prefer } : {}),
      };
    });
  }

  /**
   * Bring the built-in fields up to date: what each entry field links to, and fields that changed
   * kind. Titles and occupations that were text become Title and Occupation entries (one per
   * name); Climate and Passability become dropdowns that keep any value already written.
   */
  private syncFieldDefs(): void {
    if (!this.types().length) return;
    const defaults = new Map(DEFAULT_FIELDS.map((d) => [`${d.type}.${d.key}`, d]));
    const rows = this.db.prepare("SELECT type, key, kind, options FROM field_defs").all() as {
      type: string;
      key: string;
      kind: FieldDef["kind"];
      options: string | null;
    }[];
    const values = this.db.prepare(
      "SELECT f.id, f.value FROM field_values f JOIN entries e ON e.id = f.entry_id WHERE f.field = ? AND e.type IN (SELECT value FROM json_each(?))",
    );
    const setValue = this.db.prepare("UPDATE field_values SET value = ? WHERE id = ?");
    const update = this.db.prepare(
      "UPDATE field_defs SET kind = ?, options = ?, targets = ?, prefer = ?, when_blocks = ? WHERE type = ? AND key = ?",
    );
    this.db.transaction(() => {
      for (const r of rows) {
        const d = defaults.get(`${r.type}.${r.key}`);
        if (!d) continue;
        const held = (
          values.all(r.key, JSON.stringify(this.typeAndDescendants(r.type))) as {
            id: number;
            value: string;
          }[]
        ).map((v) => ({ id: v.id, value: JSON.parse(v.value) as FieldValue }));
        let options = r.options ? (JSON.parse(r.options) as string[]) : null;
        if (d.kind === "entry" && r.kind !== "entry" && d.targets?.length) {
          // "King of Spain" written as text becomes a link to the Title entry of that name.
          const type = d.targets[0]!;
          const made = new Map<string, string>();
          for (const v of held) {
            if (typeof v.value === "object") continue;
            const name = String(v.value).trim();
            if (!name) continue;
            const key = name.toLowerCase();
            let id =
              made.get(key) ??
              (
                this.db
                  .prepare("SELECT id FROM entries WHERE type = ? AND lower(title) = ?")
                  .get(type, key) as { id: string } | undefined
              )?.id;
            id ??= this.createEntry({ type, title: name, startKind: "beginning" });
            made.set(key, id);
            setValue.run(JSON.stringify({ entry: id }), v.id);
          }
        }
        if (d.kind === "choice") {
          // Keep what was written: a value outside the list is added to it.
          const extra = held.map((v) => String(v.value)).filter((v) => v && !d.options?.includes(v));
          options = [
            ...new Set([
              ...(d.options ?? []),
              ...(options ?? []).filter((o) => !d.options?.includes(o) && r.kind === "choice"),
              ...extra,
            ]),
          ];
        }
        update.run(
          d.kind,
          options ? JSON.stringify(options) : null,
          JSON.stringify(d.targets ?? []),
          JSON.stringify(d.prefer ?? []),
          JSON.stringify(d.when ?? []),
          r.type,
          r.key,
        );
      }
    })();
    this.typeCache = null;
  }

  fieldsFor(type: string): FieldDef[] {
    return fieldsForType(type, this.types(), this.fieldDefs());
  }

  relationKinds(): RelationKind[] {
    return (
      this.db.prepare("SELECT * FROM relation_kinds ORDER BY rowid").all() as {
        id: string;
        forward: string;
        reverse: string;
        category: RelationKind["category"];
        symmetric: number;
        persistence: Persistence;
      }[]
    ).map((k) => ({ ...k, symmetric: k.symmetric === 1 }));
  }

  /* ----------------------------- entries ---------------------------- */

  private entryRow(id: string): EntryRow {
    const row = this.db.prepare("SELECT * FROM entries WHERE id = ?").get(id) as EntryRow | undefined;
    if (!row) throw new NotFoundError(`No entry "${id}"`);
    return row;
  }

  /** Whether an entry exists at t (an entry with no dates always does). */
  existsAt(id: string, t: number): boolean {
    return (
      this.db.prepare(`SELECT 1 FROM entries e WHERE e.id = @id AND ${existsAt("e")}`).get({ id, t }) !==
      undefined
    );
  }

  exists(id: string): boolean {
    return this.db.prepare("SELECT 1 FROM entries WHERE id = ?").get(id) !== undefined;
  }

  private rowToEntry(row: EntryRow): Entry {
    const aliases = (
      this.db
        .prepare("SELECT * FROM entry_aliases WHERE entry_id = ? ORDER BY id")
        .all(row.id) as (SpannedRow & {
        name: string;
      })[]
    ).map((a) => ({ name: a.name, ...rowRange(a) }));
    const tags = (
      this.db.prepare("SELECT tag FROM entry_tags WHERE entry_id = ? ORDER BY tag").all(row.id) as {
        tag: string;
      }[]
    ).map((t) => t.tag);
    const entry: Entry = {
      id: row.id,
      type: row.type,
      title: row.title,
      summary: row.summary,
      importance: row.level,
      status: row.status as Entry["status"],
      tags,
      aliases,
    };
    if (row.time_start !== null || row.time_end !== null)
      entry.time = { start: row.time_start, end: row.time_end };
    const ts = parseSpan(row.time_start_span);
    const te = parseSpan(row.time_end_span);
    if (ts) entry.timeStart = ts;
    if (te) entry.timeEnd = te;
    if (row.body) entry.body = JSON.parse(row.body);
    if (row.start_kind !== "date") entry.startKind = row.start_kind;
    if (row.end_kind !== defaultEndKind(row.time_end !== null)) entry.endKind = row.end_kind;
    return entry;
  }

  getEntry(id: string): Entry & { createdAt: string; updatedAt: string } {
    const row = this.entryRow(id);
    return { ...this.rowToEntry(row), createdAt: row.created_at, updatedAt: row.updated_at };
  }

  /** Editable state of an entry, in the same shape as a patch (dates as text). */
  entryState(id: string): EntryState {
    const e = this.getEntry(id);
    const ctx = this.dateContext();
    const text = (spans?: RangeSpans) => (spans ? rangeToText(spans.start, spans.end, ctx) : undefined);
    const withTime = <T extends object>(obj: T, spans?: RangeSpans) => {
      const t = text(spans);
      return t ? { ...obj, time: t } : obj;
    };
    const values = this.db
      .prepare("SELECT * FROM field_values WHERE entry_id = ? ORDER BY field, valid_start")
      .all(id) as (SpannedRow & {
      field: string;
      value: string;
    })[];
    const parents = this.db
      .prepare("SELECT * FROM placements WHERE entry_id = ? ORDER BY valid_start")
      .all(id) as (SpannedRow & {
      parent_id: string;
    })[];
    const detail = this.db.prepare("SELECT * FROM event_details WHERE entry_id = ?").get(id) as
      { location_id: string | null; parent_event_id: string | null } | undefined;
    return {
      type: e.type,
      title: e.title,
      summary: e.summary,
      body: e.body ?? null,
      importance: e.importance,
      status: e.status,
      tags: e.tags,
      time: rangeToText(e.timeStart, e.timeEnd, ctx),
      startKind: e.startKind ?? "date",
      endKind: e.endKind ?? defaultEndKind(e.time?.end != null),
      aliases: e.aliases.map((a) => withTime({ name: a.name }, a.spans)),
      fields: values.map((v) =>
        withTime({ field: v.field, value: JSON.parse(v.value) as FieldValue }, rowRange(v).spans),
      ),
      parents: parents.map((p) => withTime({ parent: p.parent_id }, rowRange(p).spans)),
      location: detail?.location_id ?? null,
      parentEvent: detail?.parent_event_id ?? null,
    };
  }

  private parseTime(text: string | undefined, what: string) {
    if (text === undefined || text.trim() === "") return undefined;
    try {
      const r = parseRange(text, this.dateContext());
      return { valid: r.range, spans: { start: r.start, end: r.end } };
    } catch (err) {
      throw new InputError(`${what}: ${(err as Error).message}`);
    }
  }

  private requireEntry(id: string, what: string): void {
    if (!this.exists(id)) throw new InputError(`${what}: no entry "${id}"`);
  }

  createEntry(input: EntryCreate): string {
    const id = input.id ?? ulid().toLowerCase();
    if (this.exists(id)) throw new InputError(`An entry "${id}" already exists`);
    const type = this.resolveType(input.type);
    const at = now();
    this.db.transaction(() => {
      this.db
        .prepare("INSERT INTO entries (id, type, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
        .run(id, type, input.title, at, at);
      const { id: _id, kind, ...patch } = input;
      this.applyPatch(id, patch);
      if (kind) {
        const block = this.blocks.blocks().find((b) => b.id === kind);
        const slot = block && this.blocks.slots().find((s) => s.id === block.slot);
        if (
          !block ||
          !slot ||
          !["nature", "form", "group-kind", "event-kind"].includes(slot.id) ||
          !slot.appliesTo.some((t) => this.typeIsA(type, t))
        )
          throw new InputError(`"${kind}" is not a nature or form for a ${type}`);
        this.db.prepare("DELETE FROM picks WHERE entry_id = ? AND slot = ?").run(id, slot.id);
        this.addPicksWhereEmpty(id, kindPicks(kind));
      }
      this.requireStartDate(id);
      this.assignPlaceDefaults([id]);
      this.assignGroupKinds([id]);
      // An event given no kind gets the one its title gives away ("Battle of", "Treaty of").
      if (this.typeIsA(type, "event")) {
        const guess = guessEventKind(this.entryInfo(id)?.title ?? "");
        const hasKind = this.db
          .prepare("SELECT 1 FROM picks WHERE entry_id = ? AND slot = 'event-kind'")
          .get(id);
        if (guess && !hasKind) this.addPicksWhereEmpty(id, guess);
      }
    })();
    return id;
  }

  /**
   * A place with no form gets the form, map tier and shape its type proposes (a City is a
   * Settlement at settlement tier, drawn as a point; a Ruin a ruined Structure), in each slot
   * it picks nothing in. Each is an ordinary pick, changed on the page like any other.
   * Without ids: every place.
   */
  assignPlaceDefaults(ids?: string[]): void {
    const slots = new Set(this.blocks.slots().map((s) => s.id));
    if (!slots.has("form")) return;
    const blocks = new Map(this.blocks.blocks().map((b) => [b.id, b.slot]));
    const parent = new Map(this.types().map((t) => [t.id, t.parent]));
    const proposal = (type: string) => {
      for (let t: string | undefined = type; t; t = parent.get(t))
        if (PLACE_TYPE_DEFAULTS[t]) return PLACE_TYPE_DEFAULTS[t]!;
      return undefined;
    };
    const rows = (
      ids
        ? ids.map((id) => this.db.prepare("SELECT id, type FROM entries WHERE id = ?").get(id))
        : this.db.prepare("SELECT id, type FROM entries").all()
    ) as ({ id: string; type: string } | undefined)[];
    const ins = this.db.prepare("INSERT INTO picks (id, entry_id, slot, block) VALUES (?, ?, ?, ?)");
    for (const r of rows) {
      if (!r || !this.typeIsA(r.type, "place")) continue;
      const used = new Set(
        (this.db.prepare("SELECT slot FROM picks WHERE entry_id = ?").all(r.id) as { slot: string }[]).map(
          (x) => x.slot,
        ),
      );
      for (const b of proposal(r.type) ?? []) {
        const slot = blocks.get(b);
        if (!slot || used.has(slot)) continue;
        ins.run(ulid().toLowerCase(), r.id, slot, b);
        used.add(slot);
      }
    }
  }

  /**
   * Religions, religion families and faiths are groups of the Faith kind: each gets that pick
   * where it has no kind. Without ids: every group.
   */
  assignGroupKinds(ids?: string[]): void {
    if (!this.blocks.slots().some((s) => s.id === "group-kind")) return;
    const types = this.types().map((t) => t.id);
    const slotOf = new Map(this.blocks.blocks().map((b) => [b.id, b.slot]));
    for (const [root, kind] of Object.entries(GROUP_TYPE_KINDS)) {
      const under = types.filter((t) => this.typeIsA(t, root));
      if (!under.length) continue;
      const marks = under.map(() => "?").join(", ");
      const rows = (
        ids
          ? ids.length
            ? this.db
                .prepare(
                  `SELECT id FROM entries WHERE type IN (${marks}) AND id IN (${ids.map(() => "?").join(", ")})`,
                )
                .all(...under, ...ids)
            : []
          : this.db.prepare(`SELECT id FROM entries WHERE type IN (${marks})`).all(...under)
      ) as { id: string }[];
      for (const r of rows) this.addPicksWhereEmpty(r.id, [kind], slotOf);
    }
  }

  /**
   * Is the entry of this type? An old type id stands for what it became: "culture" is a Group
   * of the Culture kind, "city" a Place of the Settlement form.
   */
  entryIsA(id: string, type: string): boolean {
    const info = this.entryInfo(id);
    if (!info) return false;
    const legacy = this.types().some((t) => t.id === type) ? undefined : LEGACY_TYPES[type];
    if (!legacy) return this.typeIsA(info.type, type);
    if (!this.typeIsA(info.type, legacy.type)) return false;
    if (!legacy.signature.length) return true;
    return (
      this.db
        .prepare(
          `SELECT 1 FROM picks WHERE entry_id = ? AND block IN (${legacy.signature.map(() => "?").join(", ")}) LIMIT 1`,
        )
        .get(id, ...legacy.signature) !== undefined
    );
  }

  /** Does a polity control this place, or a place it lies in, at t? */
  controlledAt(place: string, t: number): boolean {
    const chain = this.breadcrumbAt(place, t);
    return chain.some((p) =>
      this.territory
        .coverages("WHERE place_id = ? AND layer = 'control'", [p])
        .some((c) =>
          isValidAt(coverageRange(c, this.entryInfo(c.place)?.time, this.entryInfo(c.holder)?.time).range, t),
        ),
    );
  }

  /** A type id, or the type an old one became (City is a Place now; see LEGACY_TYPES). */
  resolveType(type: string): string {
    if (this.types().some((t) => t.id === type)) return type;
    const legacy = LEGACY_TYPES[type];
    if (legacy && this.types().some((t) => t.id === legacy.type)) return legacy.type;
    throw new InputError(`Unknown type "${type}"`);
  }

  /** Pick these blocks for an entry, each in a slot where it picks nothing yet. */
  private addPicksWhereEmpty(
    id: string,
    blocks: readonly string[],
    slotOf = new Map(this.blocks.blocks().map((b) => [b.id, b.slot])),
  ): void {
    const used = new Set(
      (this.db.prepare("SELECT slot FROM picks WHERE entry_id = ?").all(id) as { slot: string }[]).map(
        (x) => x.slot,
      ),
    );
    const ins = this.db.prepare("INSERT INTO picks (id, entry_id, slot, block) VALUES (?, ?, ?, ?)");
    for (const b of blocks) {
      const slot = slotOf.get(b);
      if (!slot || used.has(slot)) continue;
      ins.run(ulid().toLowerCase(), id, slot, b);
      used.add(slot);
    }
  }

  /**
   * Events, once their banks are in: "took part in" relations become participants, and events
   * with no kind get the one their title gives away ("Battle of", "Treaty of"), once.
   */
  private upgradeEvents(): void {
    if (!this.types().some((t) => t.id === "event")) return;
    this.events.convertParticipations();
    if (this.getMeta("event-kinds-guessed") !== undefined) return;
    if (!this.blocks.slots().some((x) => x.id === "event-kind")) return;
    this.db.transaction(() => {
      const slotOf = new Map(this.blocks.blocks().map((b) => [b.id, b.slot]));
      const under = this.typeAndDescendants("event");
      const rows = this.db
        .prepare(
          `SELECT id, title FROM entries WHERE type IN (SELECT value FROM json_each(?))
           AND id NOT IN (SELECT entry_id FROM picks WHERE slot = 'event-kind')`,
        )
        .all(JSON.stringify(under)) as { id: string; title: string }[];
      for (const r of rows) {
        const guess = guessEventKind(r.title);
        if (guess) this.addPicksWhereEmpty(r.id, guess, slotOf);
      }
      this.setMeta("event-kinds-guessed", "1");
    })();
  }

  /** Every event's location, parent, parts, sides and changes, for an export. */
  private eventData(): EventDetail[] {
    const details = new Map(
      (
        this.db.prepare("SELECT * FROM event_details").all() as {
          entry_id: string;
          location_id: string | null;
          parent_event_id: string | null;
        }[]
      ).map((d) => [d.entry_id, d]),
    );
    const ids = [...new Set([...details.keys(), ...this.events.eventIds()])].sort();
    return ids.map((id) => {
      const d = details.get(id);
      return {
        entry: id,
        ...(d?.location_id ? { location: d.location_id } : {}),
        ...(d?.parent_event_id ? { parent: d.parent_event_id } : {}),
        ...this.events.data(id),
      };
    });
  }

  /**
   * Old types that natures and forms replaced (Character, Deity, City, Region, Ruin...): their
   * entries become People and Places with the matching picks (a Deity is Divine, a City a
   * Settlement, a Ruin a ruined Structure), types made under them move up, and the old types go.
   */
  private retireLegacyTypes(): void {
    const types = this.types();
    const family = new Map(types.map((t) => [t.id, t.family]));
    const old = Object.keys(LEGACY_TYPES).filter(
      (id) =>
        family.has(id) &&
        family.has(LEGACY_TYPES[id]!.type) &&
        (family.get(id) === LEGACY_TYPES[id]!.type || this.typeIsA(id, LEGACY_TYPES[id]!.type)),
    );
    const known = new Set(this.blocks.blocks().map((b) => b.id));
    const ready = old.filter((id) => LEGACY_TYPES[id]!.blocks.every((b) => known.has(b)));
    old.splice(0, old.length, ...ready);
    if (!old.length || !this.blocks.slots().some((s) => s.id === "form" || s.id === "nature")) return;
    const slotOf = new Map(this.blocks.blocks().map((b) => [b.id, b.slot]));
    this.db.transaction(() => {
      const parent = new Map(types.map((t) => [t.id, t.parent]));
      const target = (id: string) => LEGACY_TYPES[id]!.type;
      for (const t of types)
        if (t.parent && old.includes(t.parent)) {
          let p: string | undefined = t.parent;
          while (p && old.includes(p)) p = parent.get(p);
          this.db.prepare("UPDATE entry_types SET parent = ? WHERE id = ?").run(p ?? target(t.parent), t.id);
        }
      for (const id of old) {
        const rows = this.db.prepare("SELECT id FROM entries WHERE type = ?").all(id) as { id: string }[];
        for (const r of rows) this.addPicksWhereEmpty(r.id, LEGACY_TYPES[id]!.blocks, slotOf);
        this.db.prepare("UPDATE entries SET type = ? WHERE type = ?").run(target(id), id);
        this.db.prepare("UPDATE OR IGNORE field_defs SET type = ? WHERE type = ?").run(target(id), id);
        this.db.prepare("DELETE FROM field_defs WHERE type = ?").run(id);
        // Banks of the old type open on the new one with its kind (Culture banks on Culture groups).
        const sig = LEGACY_TYPES[id]!.signature;
        const slotRows = this.db.prepare("SELECT id, applies_to, when_blocks FROM slots").all() as {
          id: string;
          applies_to: string;
          when_blocks: string;
        }[];
        for (const s of slotRows) {
          const applies = JSON.parse(s.applies_to) as string[];
          if (!applies.includes(id)) continue;
          const when = JSON.parse(s.when_blocks) as string[];
          this.db
            .prepare("UPDATE slots SET applies_to = ?, when_blocks = ? WHERE id = ?")
            .run(
              JSON.stringify([...new Set(applies.map((a) => (a === id ? target(id) : a)))]),
              JSON.stringify(when.length ? when : [...sig]),
              s.id,
            );
        }
        this.db.prepare("UPDATE presets SET applies_to = ? WHERE applies_to = ?").run(target(id), id);
        this.db.prepare("DELETE FROM entry_types WHERE id = ?").run(id);
      }
    })();
    this.typeCache = null;
  }

  /** A place's form at t: its pick then, else Landform (the slot's default). */
  formAt(id: string, t: number): string {
    const p = this.blocks.picks("WHERE entry_id = ? AND slot = 'form'", [id]);
    if (!p.length) return "form-landform";
    return p.find((x) => isValidAt(x.valid, t))?.block ?? "";
  }

  updateEntry(id: string, patch: EntryPatch): void {
    this.entryRow(id);
    this.db.transaction(() => {
      this.applyPatch(id, patch);
      // Older entries may lack a start; only insist when the dates or the type are being edited.
      if (patch.time !== undefined || patch.type !== undefined || patch.startKind !== undefined)
        this.requireStartDate(id);
    })();
  }

  private requireStartDate(id: string): void {
    const row = this.db.prepare("SELECT type, time_start, start_kind FROM entries WHERE id = ?").get(id) as {
      type: string;
      time_start: number | null;
      start_kind: StartKind;
    };
    if (row.time_start === null && row.start_kind !== "beginning" && needsStartDate(row.type, this.types()))
      throw new InputError(
        "An in-world entry needs a start date, for example 1574, 44 BC or c.1440, or “since the beginning”. Leave the end empty if it still exists.",
      );
  }

  /**
   * The years the date slider covers: from the first to the last event, since events are what
   * makes history. Natural places that started in 10000 BC would otherwise squash the slider.
   * A world without dated events falls back to every entry's dates.
   */
  timeSpan(): { start: number | null; end: number | null } {
    const span = (where: string, params: unknown[]) =>
      this.db
        .prepare(
          `SELECT min(time_start) AS start, max(coalesce(time_end, time_start)) AS end FROM entries ${where}`,
        )
        .get(...params) as { start: number | null; end: number | null };
    const events = this.typeAndDescendants("event");
    const fromEvents = events.length
      ? span(`WHERE type IN (${events.map(() => "?").join(", ")})`, events)
      : { start: null, end: null };
    return fromEvents.start !== null ? fromEvents : span("", []);
  }

  /** In-world entries with no start date: older data to fix. */
  missingStartDates(): EntrySummary[] {
    const meta = this.types()
      .filter((t) => !needsStartDate(t.id, this.types()))
      .map((t) => t.id);
    return this.db
      .prepare(
        `SELECT id, type, title, summary, level AS importance, status FROM entries
         WHERE time_start IS NULL AND start_kind <> 'beginning' AND type NOT IN (${meta.map(() => "?").join(", ") || "''"})
         ORDER BY title COLLATE NOCASE`,
      )
      .all(...meta) as EntrySummary[];
  }

  /** Apply a patch and record the resulting state as a new revision. Runs inside a transaction. */
  private applyPatch(id: string, patch: EntryPatch): void {
    const sets: string[] = [];
    const params: Record<string, unknown> = { id, at: now() };
    const set = (col: string, value: unknown) => {
      sets.push(`${col} = @${col}`);
      params[col] = value;
    };
    if (patch.type !== undefined) {
      set("type", this.resolveType(patch.type));
      // An old type (City, Deity) becomes its nature or form, as picks.
      if (!this.types().some((t) => t.id === patch.type) && LEGACY_TYPES[patch.type])
        this.addPicksWhereEmpty(id, LEGACY_TYPES[patch.type]!.blocks);
    }
    if (patch.title !== undefined) set("title", patch.title);
    if (patch.summary !== undefined) set("summary", patch.summary);
    if (patch.importance !== undefined) set("level", patch.importance);
    if (patch.status !== undefined) set("status", patch.status);
    if (patch.body !== undefined) {
      set("body", json(patch.body));
      set("body_text", extractText(patch.body));
    }
    if (patch.time !== undefined) {
      const r = this.parseTime(patch.time, "Date");
      set("time_start", r?.valid.start ?? null);
      set("time_end", r?.valid.end ?? null);
      set("time_start_span", json(r?.spans.start));
      set("time_end_span", json(r?.spans.end));
    }
    if (patch.time !== undefined || patch.startKind !== undefined || patch.endKind !== undefined) {
      const cur = this.db
        .prepare("SELECT time_start, time_end, start_kind, end_kind FROM entries WHERE id = ?")
        .get(id) as {
        time_start: number | null;
        time_end: number | null;
        start_kind: StartKind;
        end_kind: EndKind;
      };
      const hasStart = patch.time !== undefined ? params.time_start != null : cur.time_start !== null;
      const hasEnd = patch.time !== undefined ? params.time_end != null : cur.time_end !== null;
      const startKind = patch.startKind ?? (hasStart ? "date" : cur.start_kind);
      let endKind: EndKind;
      if (patch.endKind) endKind = patch.endKind;
      else if (hasEnd) endKind = cur.end_kind === "before" ? "before" : "date";
      else endKind = cur.end_kind === "unknown" ? "unknown" : "still";
      const problem = boundsProblem(startKind, endKind, hasStart, hasEnd);
      if (problem) throw new InputError(problem);
      set("start_kind", startKind);
      set("end_kind", endKind);
    }
    sets.push("updated_at = @at");
    this.db.prepare(`UPDATE entries SET ${sets.join(", ")} WHERE id = @id`).run(params);

    if (patch.tags !== undefined) {
      this.db.prepare("DELETE FROM entry_tags WHERE entry_id = ?").run(id);
      this.insertTags(id, patch.tags);
    }
    if (patch.aliases !== undefined) {
      this.db.prepare("DELETE FROM entry_aliases WHERE entry_id = ?").run(id);
      this.insertAliases(
        id,
        patch.aliases.map((a) => ({ name: a.name, ...this.parseTime(a.time, `Alias "${a.name}"`) })),
      );
    }
    const type = (this.db.prepare("SELECT type FROM entries WHERE id = ?").get(id) as { type: string }).type;
    if (patch.fields !== undefined) {
      const defs = new Map(this.fieldsFor(type).map((d) => [d.key, d]));
      this.db.prepare("DELETE FROM field_values WHERE entry_id = ?").run(id);
      const ins = this.db
        .prepare(`INSERT INTO field_values (entry_id, field, value, valid_start, valid_end, start_span, end_span)
        VALUES (@entry, @field, @value, @valid_start, @valid_end, @start_span, @end_span)`);
      for (const v of patch.fields) {
        const def = defs.get(v.field);
        if (!def) throw new InputError(`This type has no field "${v.field}"`);
        this.checkFieldValue(def, v.value);
        const r = this.parseTime(v.time, `${def.label}`);
        if (r && !def.timeVarying) throw new InputError(`${def.label} does not change over time`);
        ins.run({
          entry: id,
          field: v.field,
          value: JSON.stringify(v.value),
          ...spanColumns(r?.valid, r?.spans),
        });
      }
    }
    if (patch.parents !== undefined) {
      this.db.prepare("DELETE FROM placements WHERE entry_id = ?").run(id);
      const ins = this.db
        .prepare(`INSERT INTO placements (entry_id, parent_id, valid_start, valid_end, start_span, end_span)
        VALUES (@entry, @parent, @valid_start, @valid_end, @start_span, @end_span)`);
      for (const p of patch.parents) {
        this.requireEntry(p.parent, "Parent place");
        if (p.parent === id) throw new InputError("A place cannot be inside itself");
        // A group sits inside another group: a chapter in its order, a faith in its religion.
        if (this.typeIsA(type, "group") && !this.typeIsA(this.entryInfo(p.parent)?.type ?? "", "group"))
          throw new InputError(
            `${this.entryInfo(p.parent)?.title ?? p.parent} is not a group: a group is part of another group`,
          );
        const r = this.parseTime(p.time, "Parent place");
        ins.run({ entry: id, parent: p.parent, ...spanColumns(r?.valid, r?.spans) });
      }
      if (this.ancestorsAny(id).includes(id))
        throw new InputError("These parents would put the place inside itself");
    }
    if (this.typeIsA(type, "event")) {
      const current = this.db.prepare("SELECT * FROM event_details WHERE entry_id = ?").get(id) as
        { location_id: string | null; parent_event_id: string | null } | undefined;
      const location = patch.location !== undefined ? patch.location : (current?.location_id ?? null);
      const parentEvent =
        patch.parentEvent !== undefined ? patch.parentEvent : (current?.parent_event_id ?? null);
      if (location) this.requireEntry(location, "Location");
      if (parentEvent) {
        this.requireEntry(parentEvent, "Parent event");
        if (parentEvent === id) throw new InputError("An event cannot be part of itself");
      }
      this.db
        .prepare(
          `INSERT INTO event_details (entry_id, location_id, parent_event_id) VALUES (?, ?, ?)
           ON CONFLICT(entry_id) DO UPDATE SET location_id = excluded.location_id, parent_event_id = excluded.parent_event_id`,
        )
        .run(id, location, parentEvent);
    } else if (patch.location || patch.parentEvent) {
      throw new InputError("Only events have a location or a parent event");
    }
    if (patch.body !== undefined) this.writeMentions(id, patch.body);
    this.refreshSearch(id);
    this.db
      .prepare("INSERT INTO revisions (entry_id, at, snapshot) VALUES (?, ?, ?)")
      .run(id, params.at, JSON.stringify(this.entryState(id)));
  }

  private checkFieldValue(def: FieldDef, value: FieldValue): void {
    if (def.kind === "number" && typeof value !== "number")
      throw new InputError(`${def.label} must be a number`);
    if (def.kind === "text" && typeof value !== "string") throw new InputError(`${def.label} must be text`);
    if (def.kind === "choice" && !def.options?.includes(String(value))) {
      throw new InputError(`${def.label} must be one of: ${def.options?.join(", ")}`);
    }
    if (def.kind === "entry") {
      if (typeof value !== "object") throw new InputError(`${def.label} must link to an entry`);
      this.requireEntry(value.entry, def.label);
      if (def.targets?.length) {
        const type = this.entryInfo(value.entry)?.type ?? "";
        if (!def.targets.some((t) => this.typeIsA(type, t))) {
          const names = def.targets.map(
            (t) =>
              this.types()
                .find((x) => x.id === t)
                ?.name.toLowerCase() ?? t,
          );
          throw new InputError(
            `${def.label} must be ${names.length > 1 ? `one of: ${names.join(", ")}` : `a ${names[0]}`}`,
          );
        }
      }
    }
  }

  /** Every place above this one at any time (used to refuse cycles). */
  private ancestorsAny(id: string): string[] {
    return (
      this.db
        .prepare(
          `WITH RECURSIVE up(id, depth) AS (
             SELECT parent_id, 1 FROM placements WHERE entry_id = ?
             UNION SELECT p.parent_id, up.depth + 1 FROM placements p JOIN up ON p.entry_id = up.id WHERE up.depth < 100
           ) SELECT DISTINCT id FROM up`,
        )
        .all(id) as { id: string }[]
    ).map((r) => r.id);
  }

  deleteEntry(id: string): void {
    this.entryRow(id);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM entries_fts WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM entries WHERE id = ?").run(id);
    })();
  }

  /** Add a relation between two entries. Time is text such as "1519..1556". */
  createRelation(input: RelationInput): string {
    const kind = this.relationKinds().find((k) => k.id === input.kind);
    if (!kind) throw new InputError(`Unknown relation kind "${input.kind}"`);
    this.requireEntry(input.from, "Relation source");
    this.requireEntry(input.to, "Relation target");
    if (input.from === input.to) throw new InputError("A relation needs two different entries");
    if (
      (PERSON_RELATION_KINDS as readonly string[]).includes(kind.id) &&
      this.isPerson(input.from) &&
      this.isPerson(input.to)
    ) {
      // Between two people, family and friendship live in the people model.
      const time = this.parseTime(input.time, "Relation time");
      const before = this.people.data();
      const { people } = convertPersonRelations(
        [
          {
            id: "new",
            kind: kind.id,
            from: input.from,
            to: input.to,
            ...(input.role?.trim() ? { role: input.role.trim() } : {}),
            ...(input.note?.trim() ? { note: input.note.trim() } : {}),
            ...(time ? { valid: time.valid, spans: time.spans } : {}),
          },
        ],
        () => true,
        () => ulid().toLowerCase(),
        before,
      );
      this.db.transaction(() => {
        this.people.clearAll();
        this.people.insertAll(people);
      })();
      return "people";
    }
    const id = ulid().toLowerCase();
    const time = this.parseTime(input.time, "Relation time");
    this.db
      .prepare(
        `INSERT INTO relations (id, kind, from_id, to_id, role, note, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @kind, @from, @to, @role, @note, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id,
        kind: input.kind,
        from: input.from,
        to: input.to,
        role: input.role?.trim() || null,
        note: input.note?.trim() || null,
        ...spanColumns(time?.valid, time?.spans),
      });
    return id;
  }

  deleteRelation(id: string): void {
    const res = this.db.prepare("DELETE FROM relations WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError(`No relation "${id}"`);
  }

  /* --------------------------- transitions -------------------------- */

  private insertTransition(t: Transition): void {
    this.db
      .prepare(
        `INSERT INTO transitions (id, kind, valid_start, valid_end, span, event_id, note)
         VALUES (@id, @kind, @valid_start, @valid_end, @span, @event, @note)`,
      )
      .run({
        id: t.id,
        kind: t.kind,
        valid_start: t.valid.start,
        valid_end: t.valid.end,
        span: json(t.span),
        event: t.event ?? null,
        note: t.note ?? null,
      });
    const ins = this.db.prepare(
      "INSERT INTO transition_sides (transition_id, side, entry_id, note, sort) VALUES (?, ?, ?, ?, ?)",
    );
    t.before.forEach((x, i) => ins.run(t.id, "before", x.entry, x.note ?? null, i));
    t.after.forEach((x, i) => ins.run(t.id, "after", x.entry, x.note ?? null, i));
  }

  /** Transitions, all of them or those an entry is part of, in date order. */
  transitions(entry?: string): Transition[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM transitions
         ${entry ? "WHERE id IN (SELECT transition_id FROM transition_sides WHERE entry_id = @entry)" : ""}
         ORDER BY valid_start, id`,
      )
      .all(entry ? { entry } : {}) as {
      id: string;
      kind: Transition["kind"];
      valid_start: number;
      valid_end: number | null;
      span: string | null;
      event_id: string | null;
      note: string | null;
    }[];
    if (!rows.length) return [];
    const sides = this.db
      .prepare(
        `SELECT * FROM transition_sides WHERE transition_id IN (${rows.map(() => "?").join(", ")}) ORDER BY sort`,
      )
      .all(...rows.map((r) => r.id)) as {
      transition_id: string;
      side: "before" | "after";
      entry_id: string;
      note: string | null;
    }[];
    return rows.map((r) => {
      const side = (which: "before" | "after") =>
        sides
          .filter((x) => x.transition_id === r.id && x.side === which)
          .map((x) => ({ entry: x.entry_id, ...(x.note ? { note: x.note } : {}) }));
      return {
        id: r.id,
        kind: r.kind,
        valid: { start: r.valid_start, end: r.valid_end },
        ...(r.span ? { span: JSON.parse(r.span) as DateSpan } : {}),
        before: side("before"),
        after: side("after"),
        ...(r.event_id ? { event: r.event_id } : {}),
        ...(r.note ? { note: r.note } : {}),
      };
    });
  }

  transition(id: string): Transition {
    const t = this.transitions().find((x) => x.id === id);
    if (!t) throw new NotFoundError(`No transition "${id}"`);
    return t;
  }

  /** What a transition's checks need to know about an entry. */
  private transitionInfo = (id: string) => {
    const row = this.db.prepare("SELECT * FROM entries WHERE id = ?").get(id) as EntryRow | undefined;
    if (!row) return undefined;
    return {
      time: { start: row.time_start, end: row.time_end },
      timeStart: parseSpan(row.time_start_span) ?? undefined,
      timeEnd: parseSpan(row.time_end_span) ?? undefined,
    };
  };

  /** Problems with a transition: entries whose dates do not agree with it, and so on. */
  checkTransition(t: Transition): TransitionIssue[] {
    return checkTransition(t, this.transitionInfo, (id) => this.titles([id]).get(id) ?? id);
  }

  /** Build a transition from form input, refusing shapes that can never be right. */
  private transitionFromInput(id: string, raw: TransitionInput): { t: Transition; syncDates: boolean } {
    const input = TransitionInputSchema.parse(raw);
    const time = this.parseTime(input.date, "Transition date");
    if (!time?.valid || time.valid.start === null || !time.spans.start)
      throw new InputError("A transition needs a date");
    const t: Transition = {
      id,
      kind: input.kind,
      valid: time.valid,
      span: time.spans.start,
      before: input.before.map((x) => ({
        entry: x.entry,
        ...(x.note?.trim() ? { note: x.note.trim() } : {}),
      })),
      after: input.after.map((x) => ({ entry: x.entry, ...(x.note?.trim() ? { note: x.note.trim() } : {}) })),
      ...(input.event ? { event: input.event } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    };
    for (const x of [...t.before, ...t.after]) this.requireEntry(x.entry, "Transition");
    if (t.event) this.requireEntry(t.event, "Transition event");
    const seen = new Set<string>();
    for (const x of [...t.before, ...t.after]) {
      if (seen.has(x.entry)) throw new InputError(`${this.titles([x.entry]).get(x.entry)} is listed twice`);
      seen.add(x.entry);
    }
    const shape = this.checkTransition(t).find((i) => i.code === "side-count");
    if (shape) throw new InputError(shape.message);
    return { t, syncDates: input.syncDates };
  }

  /**
   * Make the entries' dates agree with a transition: entries that end get it as their end, new
   * entries get it as their start. A transition on a day ends the old entries the day before,
   * so the two never exist at once. For a year or a month both sides share that span.
   * Only entries that disagree are changed; each change is a new revision of the entry.
   */
  private syncTransitionDates(t: Transition): string[] {
    const rule = TRANSITION_RULES[t.kind];
    const span = t.span;
    if (!span) return [];
    const issues = this.checkTransition(t);
    const changed: string[] = [];
    const ctx = this.dateContext();
    const cal = this.loadCalendars().compiled.get(span.calendarId);
    if (!cal) return [];
    const fine = ["day", "hour", "minute", "second"].includes(span.precision);
    let endSpan = span;
    if (fine) {
      const d = toCalendarDate(span.start - 1, cal);
      endSpan = spanFromParts({ year: d.year, month: d.month, day: d.day }, cal);
    }
    const update = (id: string, which: "start" | "end") => {
      const row = this.entryRow(id);
      const start = which === "start" ? span : parseSpan(row.time_start_span);
      const end = which === "end" ? endSpan : parseSpan(row.time_end_span);
      if (which === "start" && end && end.end <= span.start)
        throw new InputError(`${row.title} ends before the transition, so it cannot begin there`);
      if (which === "end" && start && start.start >= endSpan.end)
        throw new InputError(`${row.title} begins after the transition, so it cannot end there`);
      if (which === "end" && !start && row.time_start !== null)
        throw new InputError(`${row.title} has a start with no typed date; set its dates by hand`);
      this.applyPatch(id, { time: rangeToText(start, end, ctx) });
      changed.push(id);
    };
    const wrong = (code: string, entry: string) => issues.some((i) => i.code === code && i.entry === entry);
    if (rule.beforeEnds) for (const x of t.before) if (wrong("should-end", x.entry)) update(x.entry, "end");
    if (rule.afterBegins)
      for (const x of t.after) if (wrong("should-begin", x.entry)) update(x.entry, "start");
    return changed;
  }

  /**
   * Add a transition. Unless syncDates is false, the entries' dates are changed to agree with it.
   * Date problems that remain come back as issues; they do not stop the save.
   */
  createTransition(input: TransitionInput): { id: string; issues: TransitionIssue[]; changed: string[] } {
    const { t, syncDates } = this.transitionFromInput(ulid().toLowerCase(), input);
    let changed: string[] = [];
    this.db.transaction(() => {
      this.insertTransition(t);
      if (syncDates) changed = this.syncTransitionDates(t);
    })();
    return { id: t.id, issues: this.checkTransition(t), changed };
  }

  updateTransition(
    id: string,
    input: TransitionInput,
  ): { id: string; issues: TransitionIssue[]; changed: string[] } {
    this.transition(id);
    const { t, syncDates } = this.transitionFromInput(id, input);
    let changed: string[] = [];
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM transitions WHERE id = ?").run(id);
      this.insertTransition(t);
      if (syncDates) changed = this.syncTransitionDates(t);
    })();
    return { id, issues: this.checkTransition(t), changed };
  }

  deleteTransition(id: string): void {
    const res = this.db.prepare("DELETE FROM transitions WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError(`No transition "${id}"`);
  }

  /** Entries before this one (through its origins) and after it (through its fates). */
  lineage(id: string): { predecessors: string[]; successors: string[] } {
    return lineageOf(id, (x) => this.transitions(x));
  }

  private insertTags(id: string, tags: readonly string[]): void {
    const ins = this.db.prepare("INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)");
    for (const t of tags) ins.run(id, t.trim().toLowerCase());
  }

  private insertAliases(
    id: string,
    aliases: readonly { name: string; valid?: TimeRange; spans?: RangeSpans }[],
  ): void {
    const ins = this.db
      .prepare(`INSERT INTO entry_aliases (entry_id, name, valid_start, valid_end, start_span, end_span)
      VALUES (@entry, @name, @valid_start, @valid_end, @start_span, @end_span)`);
    for (const a of aliases) ins.run({ entry: id, name: a.name, ...spanColumns(a.valid, a.spans) });
  }

  private writeMentions(id: string, body: unknown): void {
    this.db.prepare("DELETE FROM mentions WHERE from_id = ?").run(id);
    const ins = this.db.prepare("INSERT OR IGNORE INTO mentions (from_id, to_id) VALUES (?, ?)");
    for (const to of extractMentions(body)) if (to !== id && this.exists(to)) ins.run(id, to);
  }

  private refreshSearch(id: string): void {
    const row = this.db.prepare("SELECT title, summary, body_text FROM entries WHERE id = ?").get(id) as
      { title: string; summary: string; body_text: string } | undefined;
    this.db.prepare("DELETE FROM entries_fts WHERE id = ?").run(id);
    if (!row) return;
    const aliases = (
      this.db.prepare("SELECT name FROM entry_aliases WHERE entry_id = ?").all(id) as { name: string }[]
    )
      .map((a) => a.name)
      .join(" ");
    this.db
      .prepare("INSERT INTO entries_fts (id, title, aliases, summary, body_text) VALUES (?, ?, ?, ?, ?)")
      .run(id, row.title, aliases, row.summary, row.body_text);
  }

  /* ------------------------- lists and search ----------------------- */

  listEntries(q: {
    type?: string;
    tag?: string;
    status?: string;
    title?: string;
    /** Only entries that exist at this moment (entries without dates always do). */
    at?: number;
    /**
     * Only entries holding blocks: each group is "any of", every group must match (Undead and
     * Clergy and Paranoid). Held at `at` when it is given, else at any date.
     */
    blocks?: string[][];
    /** Research filter: only entries inside one of these, or tagged with something inside one. */
    within?: string[];
    limit?: number;
    offset?: number;
  }): {
    items: EntrySummary[];
    total: number;
  } {
    const where: string[] = [];
    const params: Record<string, unknown> = { limit: q.limit ?? 50, offset: q.offset ?? 0 };
    // An old type (?type=city) lists the places of its form.
    if (q.type && !this.types().some((t) => t.id === q.type) && LEGACY_TYPES[q.type]) {
      const legacy = LEGACY_TYPES[q.type]!;
      q = {
        ...q,
        type: legacy.type,
        blocks: [...(q.blocks ?? []), ...(legacy.signature.length ? [[...legacy.signature]] : [])],
      };
    }
    if (q.type) {
      const types = this.typeAndDescendants(q.type);
      where.push(`e.type IN (${types.map((_, i) => `@type${i}`).join(", ")})`);
      types.forEach((t, i) => (params[`type${i}`] = t));
    }
    if (q.tag) {
      where.push("EXISTS (SELECT 1 FROM entry_tags t WHERE t.entry_id = e.id AND t.tag = @tag)");
      params.tag = q.tag.toLowerCase();
    }
    if (q.status) {
      where.push("e.status = @status");
      params.status = q.status;
    }
    if (q.title) {
      where.push("e.title LIKE @title ESCAPE '\\'");
      params.title = `%${q.title.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    }
    if (q.at !== undefined) {
      where.push(existsAt("e"));
      params.t = q.at;
    }
    if (q.within?.length) {
      where.push("e.id IN (SELECT value FROM json_each(@within))");
      params.within = JSON.stringify(this.research.matching(q.within, q.at));
    }
    if (q.blocks?.length) {
      const slots = this.blocks.slots();
      const blockSlot = new Map(this.blocks.blocks().map((b) => [b.id, b.slot]));
      const when =
        q.at !== undefined
          ? " AND (p.valid_start IS NULL OR p.valid_start <= @t) AND (p.valid_end IS NULL OR p.valid_end > @t)"
          : "";
      let n = 0;
      for (const anyOf of q.blocks) {
        const ors: string[] = [];
        const ids = anyOf.map((b) => {
          params[`blk${n}`] = b;
          return `@blk${n++}`;
        });
        ors.push(
          `EXISTS (SELECT 1 FROM picks p WHERE p.entry_id = e.id AND p.block IN (${ids.join(", ")})${when})`,
        );
        // A slot's default (Mortal) counts for entries of its types that pick nothing there.
        for (const b of anyOf) {
          const s = slots.find((x) => x.default === b && x.id === blockSlot.get(b));
          if (!s) continue;
          const types = s.appliesTo.flatMap((t) => this.typeAndDescendants(t));
          const tp = types.map((t) => {
            params[`blk${n}`] = t;
            return `@blk${n++}`;
          });
          params[`blk${n}`] = s.id;
          ors.push(
            `(e.type IN (${tp.join(", ")}) AND NOT EXISTS (SELECT 1 FROM picks p WHERE p.entry_id = e.id AND p.slot = @blk${n++}))`,
          );
        }
        where.push(`(${ors.join(" OR ")})`);
      }
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      this.db.prepare(`SELECT count(*) AS n FROM entries e ${clause}`).get(params) as { n: number }
    ).n;
    const items = this.db
      .prepare(
        `SELECT id, type, title, summary, level AS importance, status FROM entries e ${clause}
         ORDER BY e.title COLLATE NOCASE LIMIT @limit OFFSET @offset`,
      )
      .all(params) as EntrySummary[];
    return { items, total };
  }

  /**
   * Where each entry sits in the tree, at `at` when given: its parent places, groups or events.
   * The list page nests entries under these (continents, then regions, then cities...).
   */
  parentsOf(ids: readonly string[], at?: number): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    if (!ids.length) return out;
    const when =
      at === undefined
        ? ""
        : " AND (valid_start IS NULL OR valid_start <= @t) AND (valid_end IS NULL OR valid_end > @t)";
    const rows = this.db
      .prepare(
        `SELECT entry_id AS id, parent_id AS parent FROM placements
         WHERE entry_id IN (SELECT value FROM json_each(@ids))${when}
         UNION SELECT entry_id AS id, parent_event_id AS parent FROM event_details
         WHERE parent_event_id IS NOT NULL AND entry_id IN (SELECT value FROM json_each(@ids))`,
      )
      .all({ ids: JSON.stringify(ids), t: at }) as { id: string; parent: string }[];
    for (const r of rows) (out[r.id] ??= []).push(r.parent);
    return out;
  }

  /**
   * The sections each entry falls in, inside its parent on the nested list: a place's form and
   * then its kind of form, a group's kind and then subtype, a person's nature and then calling,
   * other entries their type (see KIND_PATHS). Picks held at `at` when given.
   */
  kindPaths(ids: readonly string[], at?: number): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    if (!ids.length) return out;
    const types = this.types();
    const typeName = (t: string) => types.find((x) => x.id === t)?.name ?? t;
    const top = (t: string) => {
      let id = t;
      for (let p = types.find((x) => x.id === id)?.parent; p; p = types.find((x) => x.id === id)?.parent)
        id = p;
      return id;
    };
    const blockName = new Map(this.blocks.blocks().map((b) => [b.id, b.name]));
    const defaults = new Map(this.blocks.slots().map((x) => [x.id, x.default]));
    const when =
      at === undefined
        ? ""
        : " AND (valid_start IS NULL OR valid_start <= @t) AND (valid_end IS NULL OR valid_end > @t)";
    const picks = this.db
      .prepare(
        `SELECT entry_id AS id, slot, block FROM picks WHERE entry_id IN (SELECT value FROM json_each(@ids))${when} ORDER BY rowid`,
      )
      .all({ ids: JSON.stringify(ids), t: at }) as { id: string; slot: string; block: string }[];
    const held = new Map<string, Map<string, string>>();
    for (const p of picks) {
      const m = held.get(p.id) ?? held.set(p.id, new Map()).get(p.id)!;
      if (!m.has(p.slot)) m.set(p.slot, p.block);
    }
    const rows = this.db
      .prepare("SELECT id, type FROM entries WHERE id IN (SELECT value FROM json_each(?))")
      .all(JSON.stringify(ids)) as { id: string; type: string }[];
    for (const r of rows) {
      const spec = KIND_PATHS[top(r.type)];
      if (!spec) {
        out[r.id] = [typeName(r.type)];
        continue;
      }
      const mine = held.get(r.id) ?? new Map<string, string>();
      const first = mine.get(spec.slot) ?? defaults.get(spec.slot) ?? undefined;
      if (!first) {
        out[r.id] = [];
        continue;
      }
      const path = [blockName.get(first) ?? first];
      for (const slot of spec.then[first] ?? spec.otherwise ?? []) {
        if (slot === BY_TYPE) {
          path.push(typeName(r.type));
          break;
        }
        const b = mine.get(slot);
        if (b) {
          path.push(blockName.get(b) ?? b);
          break;
        }
      }
      out[r.id] = path;
    }
    return out;
  }

  /**
   * Every entry this one's page links to, and how: its parts and parents, the entries its
   * fields and text name, its relations, members, rulers, office holders and land. Each comes
   * once, with every way it is linked.
   */
  linkedEntries(id: string): (EntrySummary & { via: string[] })[] {
    this.entryRow(id);
    const labels = new Map<string, string>();
    for (const f of this.fieldDefs()) if (!labels.has(f.key)) labels.set(f.key, f.label);
    const fieldLabel = (key: string) => labels.get(key) ?? key;
    const links: [string, string][] = [];
    type Row = {
      other: string | null;
      field: string;
      name: string;
      standing: string;
      office: string;
      layer: string;
    };
    const add = (rows: unknown[], via: (r: Row) => string) =>
      (rows as Row[]).forEach((r) => r.other && r.other !== id && links.push([r.other, via(r)]));
    const q = (sql: string) => this.db.prepare(sql).all({ id });
    add(q("SELECT entry_id AS other FROM placements WHERE parent_id = @id"), () => "sub-entry");
    add(q("SELECT parent_id AS other FROM placements WHERE entry_id = @id"), () => "parent");
    add(q("SELECT entry_id AS other FROM event_details WHERE parent_event_id = @id"), () => "sub-entry");
    add(q("SELECT entry_id AS other FROM event_details WHERE location_id = @id"), () => "happened here");
    add(
      q("SELECT location_id AS other FROM event_details WHERE entry_id = @id AND location_id IS NOT NULL"),
      () => "where",
    );
    add(
      q(
        "SELECT parent_event_id AS other FROM event_details WHERE entry_id = @id AND parent_event_id IS NOT NULL",
      ),
      () => "part of",
    );
    // Who and what an event involves, and the events an entry took part in.
    add(
      q("SELECT entry_id AS other, coalesce(role, part) AS name FROM event_parts WHERE event_id = @id"),
      (r) => r.name,
    );
    add(
      q("SELECT event_id AS other, coalesce(role, part) AS name FROM event_parts WHERE entry_id = @id"),
      (r) => `took part (${r.name})`,
    );
    add(q("SELECT to_id AS other FROM mentions WHERE from_id = @id"), () => "mentioned");
    add(
      q(
        "SELECT json_extract(value, '$.entry') AS other, field FROM field_values WHERE entry_id = @id AND json_valid(value) AND json_extract(value, '$.entry') IS NOT NULL",
      ),
      (r) => fieldLabel(r.field),
    );
    add(
      q(
        "SELECT entry_id AS other, field FROM field_values WHERE json_valid(value) AND json_extract(value, '$.entry') = @id",
      ),
      (r) => `${fieldLabel(r.field)} (of)`,
    );
    add(
      q(
        "SELECT r.to_id AS other, k.forward AS name FROM relations r JOIN relation_kinds k ON k.id = r.kind WHERE r.from_id = @id",
      ),
      (r) => r.name,
    );
    add(
      q(
        "SELECT r.from_id AS other, k.reverse AS name FROM relations r JOIN relation_kinds k ON k.id = r.kind WHERE r.to_id = @id",
      ),
      (r) => r.name,
    );
    add(
      q("SELECT member_id AS other, standing FROM memberships WHERE polity_id = @id"),
      (r) => `member (${r.standing})`,
    );
    add(
      q("SELECT polity_id AS other, standing FROM memberships WHERE member_id = @id"),
      (r) => `belongs to (${r.standing})`,
    );
    add(q("SELECT holder_id AS other, office FROM offices WHERE polity_id = @id"), (r) => r.office);
    add(
      q("SELECT polity_id AS other, office FROM offices WHERE holder_id = @id"),
      (r) => `holds ${r.office}`,
    );
    add(
      q(
        "SELECT rr.ruler_id AS other FROM reigns g JOIN reign_rulers rr ON rr.reign_id = g.id WHERE g.polity_id = @id",
      ),
      () => "ruler",
    );
    add(
      q(
        "SELECT g.polity_id AS other FROM reigns g JOIN reign_rulers rr ON rr.reign_id = g.id WHERE rr.ruler_id = @id",
      ),
      () => "rules",
    );
    add(q("SELECT holder_id AS other, layer FROM coverages WHERE place_id = @id"), (r) =>
      this.layerName(r.layer),
    );
    add(q("SELECT place_id AS other, layer FROM coverages WHERE holder_id = @id"), (r) =>
      this.layerName(r.layer),
    );
    const via = new Map<string, Set<string>>();
    for (const [other, how] of links) (via.get(other) ?? via.set(other, new Set()).get(other)!).add(how);
    if (!via.size) return [];
    const rows = this.db
      .prepare(
        `SELECT id, type, title, summary, level AS importance, status FROM entries
         WHERE id IN (SELECT value FROM json_each(?)) ORDER BY title COLLATE NOCASE`,
      )
      .all(JSON.stringify([...via.keys()])) as EntrySummary[];
    return rows.map((r) => ({ ...r, via: [...via.get(r.id)!] }));
  }

  layerName(layer: string): string {
    return (
      (this.db.prepare("SELECT name FROM layers WHERE id = ?").get(layer) as { name: string } | undefined)
        ?.name ?? layer
    );
  }

  /** Number of entries per type (own type only). */
  countByType(at?: number): Record<string, number> {
    const rows = this.db
      .prepare(
        `SELECT type, count(*) AS n FROM entries e ${at === undefined ? "" : `WHERE ${existsAt("e")}`} GROUP BY type`,
      )
      .all({ t: at }) as {
      type: string;
      n: number;
    }[];
    return Object.fromEntries(rows.map((r) => [r.type, r.n]));
  }

  /**
   * How many people hold each nature, places each form, groups and events each kind, for the sidebar.
   * Only blocks someone holds are listed; at `at`, only entries and picks of that moment.
   */
  profileCounts(at?: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const slot of ["nature", "form", "group-kind", "event-kind"]) {
      for (const b of this.blocks.blocks()) {
        if (b.slot !== slot) continue;
        const n = this.listEntries({ blocks: [[b.id]], ...(at === undefined ? {} : { at }), limit: 0 }).total;
        if (n > 0) out[b.id] = n;
      }
    }
    return out;
  }

  tags(): { tag: string; count: number }[] {
    return this.db
      .prepare("SELECT tag, count(*) AS count FROM entry_tags GROUP BY tag ORDER BY tag")
      .all() as {
      tag: string;
      count: number;
    }[];
  }

  /**
   * Full-text search: every word must match the start of a word in a title,
   * alias, summary or body. Exact and prefix title matches come first.
   */
  search(query: string, limit = 20, at?: number): SearchHit[] {
    return this.searchAt(query, limit, at).hits;
  }

  /** Search, optionally among entries that exist at `at`; also says how many matches that hid. */
  searchAt(
    query: string,
    limit = 20,
    at?: number,
    only: { types?: string[]; blocks?: string[] } = {},
  ): { hits: SearchHit[]; hidden: number } {
    const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
    const types = only.types?.length
      ? [...new Set(only.types.flatMap((t) => this.typeAndDescendants(t)))]
      : null;
    const blocks = only.blocks?.length ? only.blocks : null;
    // A field limited to some types (a language, a burial ground) lists them before anything is typed.
    if (!words.length && !types && !blocks) return { hits: [], hidden: 0 };
    const where = [
      ...(types ? ["e.type IN (SELECT value FROM json_each(@types))"] : []),
      ...(blocks
        ? [
            "EXISTS (SELECT 1 FROM picks p WHERE p.entry_id = e.id AND p.block IN (SELECT value FROM json_each(@blocks)))",
          ]
        : []),
    ];
    const params = {
      limit: Math.max(limit, 100),
      t: at ?? 0,
      types: JSON.stringify(types ?? []),
      blocks: JSON.stringify(blocks ?? []),
    };
    const present = `(${at === undefined ? "1" : existsAt("e")}) AS present`;
    const hits = (
      words.length
        ? this.db
            .prepare(
              `SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status,
                snippet(entries_fts, 4, '[', ']', '…', 12) AS snippet, ${present}
         FROM entries_fts JOIN entries e ON e.id = entries_fts.id
         WHERE entries_fts MATCH @match ${where.map((w) => `AND ${w}`).join(" ")}
         ORDER BY bm25(entries_fts, 0, 10, 8, 3, 1), e.level DESC
         LIMIT @limit`,
            )
            .all({ ...params, match: words.map((w) => `"${w}"*`).join(" ") })
        : this.db
            .prepare(
              `SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status, '' AS snippet, ${present}
         FROM entries e WHERE ${where.join(" AND ")}
         ORDER BY e.level DESC, e.title COLLATE NOCASE LIMIT @limit`,
            )
            .all(params)
    ) as (SearchHit & { present: number })[];
    const fold = (s: string) =>
      s
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.join(" ") ?? "";
    const q = fold(words.join(" "));
    const aliasStmt = this.db.prepare("SELECT name FROM entry_aliases WHERE entry_id = ?");
    const score = (h: SearchHit) => {
      if (!q) return 0;
      const names = [h.title, ...(aliasStmt.all(h.id) as { name: string }[]).map((a) => a.name)].map(fold);
      if (names.includes(q)) return 0;
      if (names.some((n) => n.startsWith(q))) return 1;
      return 2;
    };
    const shown = hits.filter((h) => h.present === 1);
    return {
      hits: shown
        .map((h, i) => ({ h, i, s: score(h) }))
        .sort((a, b) => a.s - b.s || a.i - b.i)
        .slice(0, limit)
        .map(({ h: { present: _present, ...hit } }) => hit),
      hidden: hits.length - shown.length,
    };
  }

  /* ---------------------------- revisions --------------------------- */

  revisions(id: string): RevisionInfo[] {
    this.entryRow(id);
    return this.db
      .prepare("SELECT id, at FROM revisions WHERE entry_id = ? ORDER BY id DESC")
      .all(id) as RevisionInfo[];
  }

  revision(id: string, revisionId: number): EntryState {
    const row = this.db
      .prepare("SELECT snapshot FROM revisions WHERE entry_id = ? AND id = ?")
      .get(id, revisionId) as { snapshot: string } | undefined;
    if (!row) throw new NotFoundError(`No revision ${revisionId} for "${id}"`);
    return JSON.parse(row.snapshot) as EntryState;
  }

  /** Bring an old version back. This adds a new revision; nothing is lost. */
  restoreRevision(id: string, revisionId: number): void {
    const state = this.revision(id, revisionId);
    this.updateEntry(id, { ...state, body: state.body ?? null });
  }

  /* --------------------------- time queries ------------------------- */

  /** Name valid at t: the latest-starting dated alias valid at t, else the title. */
  nameAt(id: string, t: number): string {
    const alias = this.db
      .prepare(
        `SELECT a.name FROM entry_aliases a
         WHERE a.entry_id = @id AND (a.valid_start IS NOT NULL OR a.valid_end IS NOT NULL) AND ${validAt("a")}
         ORDER BY coalesce(a.valid_start, -9e18) DESC LIMIT 1`,
      )
      .get({ id, t }) as { name: string } | undefined;
    return alias?.name ?? this.entryRow(id).title;
  }

  parentAt(id: string, t: number): string | undefined {
    return (
      this.db
        .prepare(`SELECT p.parent_id FROM placements p WHERE p.entry_id = @id AND ${validAt("p")} LIMIT 1`)
        .get({ id, t }) as { parent_id: string } | undefined
    )?.parent_id;
  }

  /** From the root down to the entry itself. */
  breadcrumbAt(id: string, t: number): string[] {
    const chain = [id];
    for (
      let p = this.parentAt(id, t);
      p !== undefined && !chain.includes(p) && chain.length < 100;
      p = this.parentAt(p, t)
    ) {
      chain.unshift(p);
    }
    return chain;
  }

  /** Places directly inside this one at t, that exist at t. */
  childrenAt(id: string, t: number): EntrySummary[] {
    return this.db
      .prepare(
        `SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status FROM placements p JOIN entries e ON e.id = p.entry_id
         WHERE p.parent_id = @id AND ${validAt("p")}
           AND (e.time_start IS NULL OR e.time_start <= @t) AND (e.time_end IS NULL OR e.time_end > @t)
         ORDER BY e.level DESC, e.title COLLATE NOCASE`,
      )
      .all({ id, t }) as EntrySummary[];
  }

  /** Relations of an entry that hold at t (see relationRange in @lore/core for the rule). */
  relationsAt(id: string, t: number) {
    return this.allRelations(id).filter((r) => isValidAt(this.holding(r).range, t));
  }

  /** When a relation from allRelations holds. */
  holding(r: ReturnType<WorldDb["allRelations"]>[number]): RelationHolding {
    return relationRange(
      { start: r.valid_start, end: r.valid_end },
      { start: r.from_start, end: r.from_end },
      { start: r.to_start, end: r.to_end },
      r.persistence,
    );
  }

  /** Every relation of an entry, whatever its dates, with the lifespans of both ends. */
  allRelations(id: string) {
    return this.db
      .prepare(
        `SELECT r.*, k.forward, k.reverse, k.category, k.symmetric, k.persistence,
                f.time_start AS from_start, f.time_end AS from_end, f.time_start_span AS from_start_span, f.time_end_span AS from_end_span,
                o.time_start AS to_start, o.time_end AS to_end, o.time_start_span AS to_start_span, o.time_end_span AS to_end_span
         FROM relations r JOIN relation_kinds k ON k.id = r.kind
         JOIN entries f ON f.id = r.from_id JOIN entries o ON o.id = r.to_id
         WHERE r.from_id = @id OR r.to_id = @id
         ORDER BY k.category, r.kind, COALESCE(r.valid_start, f.time_start, o.time_start)`,
      )
      .all({ id }) as (SpannedRow & {
      id: string;
      kind: string;
      from_id: string;
      to_id: string;
      role: string | null;
      note: string | null;
      forward: string;
      reverse: string;
      category: string;
      symmetric: number;
      persistence: Persistence;
      from_start: number | null;
      from_end: number | null;
      from_start_span: string | null;
      from_end_span: string | null;
      to_start: number | null;
      to_end: number | null;
      to_start_span: string | null;
      to_end_span: string | null;
    })[];
  }

  fieldValues(id: string) {
    return (
      this.db
        .prepare("SELECT * FROM field_values WHERE entry_id = ? ORDER BY field, coalesce(valid_start, -9e18)")
        .all(id) as (SpannedRow & {
        field: string;
        value: string;
      })[]
    ).map((r) => ({ field: r.field, value: JSON.parse(r.value) as FieldValue, ...rowRange(r) }));
  }

  backlinks(id: string): EntrySummary[] {
    return this.db
      .prepare(
        `SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status FROM mentions m JOIN entries e ON e.id = m.from_id
         WHERE m.to_id = ? ORDER BY e.title COLLATE NOCASE`,
      )
      .all(id) as EntrySummary[];
  }

  eventDetail(id: string): { location: string | null; parentEvent: string | null } | undefined {
    const d = this.db
      .prepare("SELECT location_id, parent_event_id FROM event_details WHERE entry_id = ?")
      .get(id) as { location_id: string | null; parent_event_id: string | null } | undefined;
    return d && { location: d.location_id, parentEvent: d.parent_event_id };
  }

  subEvents(id: string) {
    return this.db
      .prepare(
        `SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status, e.time_start_span, e.time_end_span FROM event_details d
         JOIN entries e ON e.id = d.entry_id WHERE d.parent_event_id = ? ORDER BY e.time_start`,
      )
      .all(id) as (EntrySummary & { time_start_span: string | null; time_end_span: string | null })[];
  }

  /** The most important events located in a place or anywhere inside it (at any time). */
  eventsInside(placeId: string, limit = 30) {
    return this.db
      .prepare(
        `WITH RECURSIVE sub(id, depth) AS (
           SELECT @id, 0
           UNION SELECT p.entry_id, sub.depth + 1 FROM placements p JOIN sub ON p.parent_id = sub.id WHERE sub.depth < 50
         )
         SELECT * FROM (
           SELECT e.id, e.type, e.title, e.summary, e.level AS importance, e.status, e.time_start, e.time_start_span, e.time_end_span FROM event_details d
           JOIN entries e ON e.id = d.entry_id WHERE d.location_id IN (SELECT id FROM sub)
           ORDER BY e.level DESC, e.time_start LIMIT @limit
         ) ORDER BY time_start`,
      )
      .all({ id: placeId, limit }) as (EntrySummary & {
      time_start_span: string | null;
      time_end_span: string | null;
    })[];
  }

  /** Titles of many entries at once (for links in a body). */
  titles(ids: readonly string[]): Map<string, string> {
    const out = new Map<string, string>();
    const stmt = this.db.prepare("SELECT title FROM entries WHERE id = ?");
    for (const id of ids) {
      const r = stmt.get(id) as { title: string } | undefined;
      if (r) out.set(id, r.title);
    }
    return out;
  }
}
