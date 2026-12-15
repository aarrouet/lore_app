/**
 * Storage of territory: layers, zones (parts of a place) and coverages (what covers a place).
 * All SQL for territory lives here; WorldDb owns one TerritoryStore.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  HOLDINGS_LAYER,
  HOLDING_TERMS,
  coverageRange,
  termConflicts,
  termName,
  type Coverage,
  type CoverageEntryInfo,
  type CoverageIssue,
  type DateSpan,
  type Layer,
  type RangeSpans,
  type TerritoryData,
  type TimeRange,
  type Zone,
  checkCoverages,
} from "@lore/core";
import { InputError, NotFoundError } from "../errors.js";
import {
  type CoverageInput,
  CoverageInputSchema,
  type LayerInput,
  LayerInputSchema,
  type PromoteZoneInput,
  PromoteZoneSchema,
  type ZoneInput,
  ZoneInputSchema,
} from "./territory-input.js";

export interface TerritoryHelpers {
  parseTime(text: string | undefined, what: string): { valid: TimeRange; spans: RangeSpans } | undefined;
  requireEntry(id: string, what: string): void;
  info(id: string): CoverageEntryInfo | undefined;
  typeIsA(type: string, ancestor: string): boolean;
  /** Is this entry of this type, its kind included (a Culture is a Group of the Culture kind)? */
  entryIsA(id: string, ancestor: string): boolean;
  /** Does a polity control this place, or a place it lies in, at t? */
  controlledAt(place: string, t: number): boolean;
  /** Create a place entry (for zones promoted to places); returns its id. */
  createPlace(input: { type: string; kind?: string; title: string; parent: string; time?: string }): string;
}

interface SpannedRow {
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}
interface CoverageRow extends SpannedRow {
  id: string;
  layer: string;
  place_id: string;
  zone_id: string | null;
  holder_id: string;
  strength: string;
  share: number | null;
  certainty: Coverage["certainty"];
  note: string | null;
  terms: string;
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
function spanColumns(valid?: TimeRange, spans?: RangeSpans) {
  return {
    valid_start: valid?.start ?? null,
    valid_end: valid?.end ?? null,
    start_span: json(spans?.start),
    end_span: json(spans?.end),
  };
}
const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(?=[0-9])/, "l-")
    .slice(0, 60) || "layer";

export class TerritoryStore {
  constructor(
    private readonly db: Database.Database,
    private readonly h: TerritoryHelpers,
  ) {}

  /* ------------------------------ layers ----------------------------- */

  layers(): Layer[] {
    return (
      this.db.prepare("SELECT * FROM layers ORDER BY sort, name").all() as {
        id: string;
        name: string;
        holder_types: string;
        strengths: string;
        adds_up: number;
        inherits: number;
        exclusive: string;
        sort: number;
      }[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      holderTypes: JSON.parse(r.holder_types) as string[],
      strengths: JSON.parse(r.strengths) as string[],
      addsUp: r.adds_up === 1,
      inherits: r.inherits === 1,
      exclusive: JSON.parse(r.exclusive) as string[],
      sort: r.sort,
    }));
  }

  layer(id: string): Layer {
    const l = this.layers().find((x) => x.id === id);
    if (!l) throw new NotFoundError(`No layer "${id}"`);
    return l;
  }

  private insertLayer(l: Layer, orIgnore = false): void {
    this.db
      .prepare(
        `INSERT ${orIgnore ? "OR IGNORE " : ""}INTO layers (id, name, holder_types, strengths, adds_up, inherits, exclusive, sort)
         VALUES (@id, @name, @holder_types, @strengths, @adds_up, @inherits, @exclusive, @sort)`,
      )
      .run(this.layerColumns(l));
  }

  private layerColumns(l: Layer) {
    return {
      id: l.id,
      name: l.name,
      holder_types: JSON.stringify(l.holderTypes),
      strengths: JSON.stringify(l.strengths),
      adds_up: l.addsUp ? 1 : 0,
      inherits: l.inherits ? 1 : 0,
      exclusive: JSON.stringify(l.exclusive),
      sort: l.sort,
    };
  }

  /** Add layers that are missing (used to give a world the default layers once). */
  addLayers(layers: readonly Layer[]): void {
    for (const l of layers) this.insertLayer(l, true);
  }

  private layerFromInput(id: string, raw: LayerInput, sort: number): Layer {
    const input = LayerInputSchema.parse(raw);
    const strengths = [...new Set(input.strengths)];
    for (const x of input.exclusive)
      if (!strengths.includes(x)) throw new InputError(`“${x}” is not one of the layer's strengths`);
    return {
      id,
      name: input.name,
      holderTypes: [...new Set(input.holderTypes)],
      strengths,
      addsUp: input.addsUp,
      inherits: input.inherits,
      exclusive: [...new Set(input.exclusive)],
      sort: input.sort ?? sort,
    };
  }

  createLayer(raw: LayerInput): string {
    const parsed = LayerInputSchema.parse(raw);
    let id = parsed.id ?? slug(parsed.name);
    if (!parsed.id)
      for (let i = 2; this.layers().some((l) => l.id === id); i++) id = `${slug(parsed.name)}-${i}`;
    else if (this.layers().some((l) => l.id === id)) throw new InputError(`A layer "${id}" already exists`);
    const sort = Math.max(0, ...this.layers().map((l) => l.sort)) + 1;
    this.insertLayer(this.layerFromInput(id, raw, sort));
    return id;
  }

  updateLayer(id: string, raw: LayerInput): void {
    const current = this.layer(id);
    if (raw.id !== undefined && raw.id !== id) throw new InputError("A layer's id cannot change");
    const l = this.layerFromInput(id, raw, current.sort);
    this.db
      .prepare(
        `UPDATE layers SET name = @name, holder_types = @holder_types, strengths = @strengths, adds_up = @adds_up,
         inherits = @inherits, exclusive = @exclusive, sort = @sort WHERE id = @id`,
      )
      .run(this.layerColumns(l));
  }

  /** Remove a layer and every coverage on it. */
  deleteLayer(id: string): number {
    this.layer(id);
    const n = (
      this.db.prepare("SELECT count(*) AS n FROM coverages WHERE layer = ?").get(id) as { n: number }
    ).n;
    this.db.prepare("DELETE FROM layers WHERE id = ?").run(id);
    return n;
  }

  /* ------------------------------- zones ----------------------------- */

  zones(place?: string): Zone[] {
    return (
      this.db
        .prepare(`SELECT * FROM zones ${place ? "WHERE place_id = ?" : ""} ORDER BY name COLLATE NOCASE, id`)
        .all(...(place ? [place] : [])) as {
        id: string;
        place_id: string;
        name: string;
        note: string | null;
      }[]
    ).map((r) => ({ id: r.id, place: r.place_id, name: r.name, ...(r.note ? { note: r.note } : {}) }));
  }

  zone(id: string): Zone {
    const z = this.zones().find((x) => x.id === id);
    if (!z) throw new NotFoundError(`No zone "${id}"`);
    return z;
  }

  private requirePlace(id: string, what: string): void {
    this.h.requireEntry(id, what);
    const info = this.h.info(id);
    if (!info || !this.h.typeIsA(info.type, "place"))
      throw new InputError(`${what}: ${info?.title ?? id} is not a place. Layers cover places only.`);
  }

  createZone(raw: ZoneInput): string {
    const input = ZoneInputSchema.parse(raw);
    this.requirePlace(input.place, "Zone");
    const existing = this.zones(input.place).find((z) => z.name.toLowerCase() === input.name.toLowerCase());
    if (existing)
      throw new InputError(`${this.h.info(input.place)?.title} already has a part called “${existing.name}”`);
    const id = ulid().toLowerCase();
    this.db
      .prepare("INSERT INTO zones (id, place_id, name, note) VALUES (?, ?, ?, ?)")
      .run(id, input.place, input.name, input.note?.trim() || null);
    return id;
  }

  updateZone(id: string, raw: ZoneInput): void {
    const zone = this.zone(id);
    const input = ZoneInputSchema.parse(raw);
    if (input.place !== zone.place) throw new InputError("A part cannot move to another place");
    this.db
      .prepare("UPDATE zones SET name = ?, note = ? WHERE id = ?")
      .run(input.name, input.note?.trim() || null, id);
  }

  /** Remove a zone and the coverages on it. */
  deleteZone(id: string): void {
    this.zone(id);
    this.db.prepare("DELETE FROM zones WHERE id = ?").run(id);
  }

  /** Make a zone a place of its own inside its place. Its coverages move to the new place. */
  promoteZone(id: string, raw: PromoteZoneInput): string {
    const zone = this.zone(id);
    const input = PromoteZoneSchema.parse(raw);
    let created = "";
    this.db.transaction(() => {
      created = this.h.createPlace({
        type: input.type,
        ...(input.kind ? { kind: input.kind } : {}),
        title: input.title ?? zone.name,
        parent: zone.place,
        ...(input.time !== undefined ? { time: input.time } : {}),
      });
      const info = this.h.info(created);
      if (!info || !this.h.typeIsA(info.type, "place"))
        throw new InputError("A part can only become a place");
      this.db.prepare("UPDATE coverages SET place_id = ?, zone_id = NULL WHERE zone_id = ?").run(created, id);
      this.db.prepare("DELETE FROM zones WHERE id = ?").run(id);
    })();
    return created;
  }

  /* ----------------------------- coverages --------------------------- */

  coverages(where = "", params: unknown[] = []): Coverage[] {
    const rows = this.db
      .prepare(`SELECT * FROM coverages ${where} ORDER BY coalesce(valid_start, -9e18), rowid`)
      .all(...params) as CoverageRow[];
    return rows.map((r) => this.rowToCoverage(r));
  }

  private rowToCoverage(r: CoverageRow): Coverage {
    return {
      id: r.id,
      layer: r.layer,
      place: r.place_id,
      ...(r.zone_id ? { zone: r.zone_id } : {}),
      holder: r.holder_id,
      strength: r.strength,
      ...(r.share !== null ? { share: r.share } : {}),
      certainty: r.certainty,
      ...(r.note ? { note: r.note } : {}),
      ...(r.terms && r.terms !== "[]" ? { terms: JSON.parse(r.terms) as string[] } : {}),
      ...rowRange(r),
    };
  }

  coverage(id: string): Coverage {
    const c = this.coverages("WHERE id = ?", [id])[0];
    if (!c) throw new NotFoundError(`No coverage "${id}"`);
    return c;
  }

  /** Coverages on a place or held by an entry, at any date. */
  coveragesOf(entry: string): Coverage[] {
    return this.coverages("WHERE place_id = ? OR holder_id = ?", [entry, entry]);
  }

  private insertCoverage(c: Coverage): void {
    this.db
      .prepare(
        `INSERT INTO coverages (id, layer, place_id, zone_id, holder_id, strength, share, certainty, note, terms, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @layer, @place, @zone, @holder, @strength, @share, @certainty, @note, @terms, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: c.id,
        layer: c.layer,
        place: c.place,
        zone: c.zone ?? null,
        holder: c.holder,
        strength: c.strength,
        share: c.share ?? null,
        certainty: c.certainty,
        note: c.note ?? null,
        terms: JSON.stringify(c.terms ?? []),
        ...spanColumns(c.valid, c.spans),
      });
  }

  /** Build a coverage from form input, refusing what can never be right. Runs in a transaction. */
  private coverageFromInput(id: string, raw: CoverageInput): Coverage {
    const input = CoverageInputSchema.parse(raw);
    const layer = this.layers().find((l) => l.id === input.layer);
    if (!layer) throw new InputError(`No layer "${input.layer}"`);
    this.requirePlace(input.place, layer.name);
    this.h.requireEntry(input.holder, layer.name);
    if (input.holder === input.place) throw new InputError("A place cannot cover itself");
    if (!layer.strengths.includes(input.strength))
      throw new InputError(`${layer.name}: choose one of ${layer.strengths.join(", ")}`);
    let zone = input.zone ?? undefined;
    if (input.newZone) {
      const existing = this.zones(input.place).find(
        (z) => z.name.toLowerCase() === input.newZone?.toLowerCase(),
      );
      zone = existing?.id ?? this.createZone({ place: input.place, name: input.newZone });
    } else if (zone && this.zone(zone).place !== input.place) {
      throw new InputError("That part belongs to another place");
    }
    const time = this.h.parseTime(input.time, `${layer.name} dates`);
    const terms = [...new Set(input.terms ?? [])];
    for (const t of terms)
      if (!HOLDING_TERMS.some((x) => x.id === t)) throw new InputError(`No holding term "${t}"`);
    return {
      id,
      layer: layer.id,
      place: input.place,
      ...(zone ? { zone } : {}),
      holder: input.holder,
      strength: input.strength,
      ...(input.share !== null && input.share !== undefined ? { share: input.share } : {}),
      certainty: input.certainty,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(terms.length ? { terms } : {}),
      ...(time ? { valid: time.valid, spans: time.spans } : {}),
    };
  }

  createCoverage(raw: CoverageInput): string {
    const id = ulid().toLowerCase();
    this.db.transaction(() => this.insertCoverage(this.coverageFromInput(id, raw)))();
    return id;
  }

  updateCoverage(id: string, raw: CoverageInput): void {
    this.coverage(id);
    this.db.transaction(() => {
      const c = this.coverageFromInput(id, raw);
      this.db.prepare("DELETE FROM coverages WHERE id = ?").run(id);
      this.insertCoverage(c);
    })();
  }

  deleteCoverage(id: string): void {
    const res = this.db.prepare("DELETE FROM coverages WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError(`No coverage "${id}"`);
  }

  /* ------------------------- whole-world data ------------------------ */

  data(): TerritoryData {
    return { layers: this.layers(), zones: this.zones(), coverages: this.coverages() };
  }

  /** Fill from exported or fixture data. Layers already present are kept. */
  insertAll(data: TerritoryData): void {
    this.addLayers(data.layers);
    const insZone = this.db.prepare("INSERT INTO zones (id, place_id, name, note) VALUES (?, ?, ?, ?)");
    for (const z of data.zones) insZone.run(z.id, z.place, z.name, z.note ?? null);
    for (const c of data.coverages) this.insertCoverage(c);
  }

  /** Insert one coverage as is (used when older data is converted). */
  addCoverage(c: Omit<Coverage, "id"> & { id?: string }): string {
    const id = c.id ?? ulid().toLowerCase();
    this.insertCoverage({ ...c, id });
    return id;
  }

  /** Every coverage problem in the world, or on some places only. Warnings only. */
  issues(places?: readonly string[]): CoverageIssue[] {
    const data = this.data();
    if (places) {
      const keep = new Set(places);
      data.coverages = data.coverages.filter((c) => keep.has(c.place));
    }
    const issues = checkCoverages(
      data,
      (id) => this.h.info(id),
      (t, a, id) => (id ? this.h.entryIsA(id, a) : this.h.typeIsA(t, a)),
    );
    // Landholdings sit inside a polity, and their terms must fit their tenure.
    for (const c of data.coverages) {
      if (c.layer !== HOLDINGS_LAYER.id) continue;
      const place = this.h.info(c.place);
      const holder = this.h.info(c.holder);
      if (!place || !holder) continue;
      const base = { coverage: c.id, coverages: [c.id], place: c.place, layer: c.layer };
      const bad = termConflicts(c.strength, c.terms ?? []);
      if (bad.length)
        issues.push({
          ...base,
          code: "term-conflict",
          message: `${holder.title} holds ${place.title} by ${c.strength}, which rules out: ${bad.map(termName).join(", ")}`,
        });
      const range = coverageRange(c, place.time, holder.time).range;
      const at = range.start ?? place.time?.start ?? null;
      if (at !== null && !this.h.controlledAt(c.place, at))
        issues.push({
          ...base,
          code: "holding-outside-polity",
          at,
          message: `${holder.title} holds ${place.title}, but no polity rules it then: a holding sits inside a polity`,
        });
    }
    return issues;
  }
}
