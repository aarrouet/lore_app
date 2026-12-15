/**
 * Storage of the block library (slots, blocks, presets) and of the dated picks entries make
 * from it. All SQL for blocks lives here; WorldDb owns one BlockStore.
 */
import type Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  type Block,
  type BlockData,
  type BlockIssue,
  type DateSpan,
  type Pick as BlockPick,
  type Preset,
  type RangeSpans,
  type Slot,
  type TimeRange,
  checkPicks,
  fitsSlot,
  heldBlocks,
  isValidAt,
} from "@lore/core";
import { InputError, NotFoundError } from "../errors.js";
import {
  type ApplyPresetInput,
  ApplyPresetSchema,
  type BlockInput,
  BlockInputSchema,
  type CopyPicksInput,
  CopyPicksSchema,
  type PickInput,
  PickInputSchema,
} from "./blocks-input.js";

export interface BlockHelpers {
  parseTime(text: string | undefined, what: string): { valid: TimeRange; spans: RangeSpans } | undefined;
  requireEntry(id: string, what: string): void;
  info(id: string): { type: string; title: string; time?: TimeRange | null } | undefined;
  typeIsA(type: string, ancestor: string): boolean;
  /** Does the entry cover a place of one of these types during the range? */
  coversPlaceType(entry: string, placeTypes: string[], range: TimeRange): boolean | undefined;
  /** What breaks a block's rule for the entry during the range (see RULES), if anything. */
  ruleBroken(entry: string, rule: string, range: TimeRange): string | undefined;
}

interface SpannedRow {
  valid_start: number | null;
  valid_end: number | null;
  start_span: string | null;
  end_span: string | null;
}
interface BlockRow {
  id: string;
  slot: string;
  name: string;
  meaning: string;
  kind: string | null;
  icon: string | null;
  requires: string | null;
  incompatible: string;
  opposite: string | null;
  rule: string | null;
  page_id: string | null;
  hidden: number;
  owner_id: string | null;
  suggested_with: string;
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
const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(?=[0-9])/, "b-")
    .slice(0, 60) || "block";

export class BlockStore {
  constructor(
    private readonly db: Database.Database,
    private readonly h: BlockHelpers,
  ) {}

  /* ------------------------------ library ---------------------------- */

  slots(): Slot[] {
    return (
      this.db.prepare("SELECT * FROM slots ORDER BY sort, name").all() as {
        id: string;
        name: string;
        applies_to: string;
        grp: string;
        mode: Slot["mode"];
        soft_limit: number | null;
        from_slots: string;
        sort: number;
        when_blocks: string;
        levels: string;
        author_only: number;
        default_block: string | null;
        inherit: number;
      }[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      appliesTo: JSON.parse(r.applies_to) as string[],
      group: r.grp,
      mode: r.mode,
      ...(r.soft_limit ? { softLimit: r.soft_limit } : {}),
      from: JSON.parse(r.from_slots) as string[],
      sort: r.sort,
      when: JSON.parse(r.when_blocks) as string[],
      levels: JSON.parse(r.levels) as string[],
      authorOnly: r.author_only === 1,
      inherit: r.inherit === 1,
      ...(r.default_block ? { default: r.default_block } : {}),
    }));
  }

  private rowToBlock(r: BlockRow): Block {
    const req = r.requires ? (JSON.parse(r.requires) as Block["requires"]) : undefined;
    return {
      id: r.id,
      name: r.name,
      meaning: r.meaning,
      slot: r.slot,
      ...(r.kind ? { kind: r.kind } : {}),
      ...(r.icon ? { icon: r.icon } : {}),
      ...(req ? { requires: req } : {}),
      incompatible: JSON.parse(r.incompatible) as string[],
      ...(r.opposite ? { opposite: r.opposite } : {}),
      ...(r.rule ? { rule: r.rule } : {}),
      ...(r.page_id ? { page: r.page_id } : {}),
      hidden: r.hidden === 1,
      ...(r.owner_id ? { owner: r.owner_id } : {}),
      suggestedWith: JSON.parse(r.suggested_with) as string[],
    };
  }

  blocks(): Block[] {
    return (this.db.prepare("SELECT * FROM blocks ORDER BY sort, rowid").all() as BlockRow[]).map((r) =>
      this.rowToBlock(r),
    );
  }

  block(id: string): Block {
    const r = this.db.prepare("SELECT * FROM blocks WHERE id = ?").get(id) as BlockRow | undefined;
    if (!r) throw new NotFoundError(`No block "${id}"`);
    return this.rowToBlock(r);
  }

  /** The blocks an entry holds at any date, slot defaults included (see heldBlocks). */
  held(entry: string): Set<string> {
    return heldBlocks(this.slots(), this.picks("WHERE entry_id = ?", [entry]));
  }

  presets(): Preset[] {
    return (
      this.db.prepare("SELECT * FROM presets ORDER BY rowid").all() as {
        id: string;
        name: string;
        meaning: string;
        applies_to: string;
        blocks: string;
      }[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      meaning: r.meaning,
      appliesTo: r.applies_to,
      blocks: JSON.parse(r.blocks) as string[],
    }));
  }

  /** Add slots, blocks and presets that are not there yet (by id). */
  addLibrary(lib: Pick3): void {
    const insSlot = this.db.prepare(
      `INSERT OR IGNORE INTO slots (id, name, applies_to, grp, mode, soft_limit, from_slots, sort, when_blocks, levels, author_only, default_block, inherit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const s of lib.slots)
      insSlot.run(
        s.id,
        s.name,
        JSON.stringify(s.appliesTo),
        s.group,
        s.mode,
        s.softLimit ?? null,
        JSON.stringify(s.from),
        s.sort,
        JSON.stringify(s.when ?? []),
        JSON.stringify(s.levels ?? []),
        s.authorOnly ? 1 : 0,
        s.default ?? null,
        s.inherit === false ? 0 : 1,
      );
    const slotIds = new Set(this.slots().map((s) => s.id));
    lib.blocks.forEach((b, i) => {
      if (slotIds.has(b.slot)) this.insertBlock(b, i, true);
    });
    const insPreset = this.db.prepare(
      "INSERT OR IGNORE INTO presets (id, name, meaning, applies_to, blocks) VALUES (?, ?, ?, ?, ?)",
    );
    for (const p of lib.presets)
      insPreset.run(p.id, p.name, p.meaning, p.appliesTo, JSON.stringify(p.blocks));
  }

  private insertBlock(b: Block, sort: number, ignore = false): void {
    this.db
      .prepare(
        `INSERT ${ignore ? "OR IGNORE " : ""}INTO blocks (id, slot, name, meaning, kind, icon, requires, incompatible, opposite, rule, page_id, hidden, sort, owner_id, suggested_with)
         VALUES (@id, @slot, @name, @meaning, @kind, @icon, @requires, @incompatible, @opposite, @rule, @page, @hidden, @sort, @owner, @suggested)`,
      )
      .run({
        id: b.id,
        slot: b.slot,
        name: b.name,
        meaning: b.meaning,
        kind: b.kind ?? null,
        icon: b.icon ?? null,
        requires: json(b.requires),
        incompatible: JSON.stringify(b.incompatible),
        opposite: b.opposite ?? null,
        rule: b.rule ?? null,
        page: b.page ?? null,
        hidden: b.hidden ? 1 : 0,
        sort,
        owner: b.owner ?? null,
        suggested: JSON.stringify(b.suggestedWith ?? []),
      });
  }

  private blockFromInput(id: string, raw: BlockInput, old?: Block): Block {
    const input = BlockInputSchema.parse(raw);
    if (!this.slots().some((s) => s.id === input.slot)) throw new InputError(`No slot "${input.slot}"`);
    const known = new Set(this.blocks().map((b) => b.id));
    for (const other of [...input.incompatible, ...(input.opposite ? [input.opposite] : [])])
      if (!known.has(other) && other !== id) throw new InputError(`No block "${other}"`);
    if (input.page) this.h.requireEntry(input.page, "Block page");
    if (input.owner) this.h.requireEntry(input.owner, "Defined by");
    const requires = input.requires
      ? {
          text: input.requires,
          ...(old?.requires?.coversPlaceType ? { coversPlaceType: old.requires.coversPlaceType } : {}),
          ...(old?.requires?.blocks ? { blocks: old.requires.blocks } : {}),
        }
      : undefined;
    return {
      id,
      name: input.name,
      meaning: input.meaning,
      slot: input.slot,
      ...(input.kind ? { kind: input.kind } : {}),
      ...(old?.icon ? { icon: old.icon } : {}),
      ...(requires ? { requires } : {}),
      incompatible: input.incompatible.filter((x) => x !== id),
      ...(input.opposite ? { opposite: input.opposite } : {}),
      ...(input.rule ? { rule: input.rule } : {}),
      ...(input.page ? { page: input.page } : {}),
      hidden: input.hidden,
      ...(input.owner ? { owner: input.owner } : {}),
      suggestedWith: old?.suggestedWith ?? [],
    };
  }

  /** Write your own block when nothing fits. */
  createBlock(raw: BlockInput): string {
    const base = raw.id ?? slug(raw.name);
    let id = base;
    for (let n = 2; this.db.prepare("SELECT 1 FROM blocks WHERE id = ?").get(id); n++) id = `${base}-${n}`;
    const sort = (
      this.db.prepare("SELECT coalesce(max(sort), 0) + 1 AS s FROM blocks").get() as { s: number }
    ).s;
    this.db.transaction(() => this.insertBlock(this.blockFromInput(id, raw), sort))();
    return id;
  }

  /** Rename, reword, hide or move a block. Picks keep pointing at it. */
  updateBlock(id: string, raw: BlockInput): void {
    const old = this.block(id);
    const b = this.blockFromInput(id, raw, old);
    this.db
      .prepare(
        `UPDATE blocks SET slot = @slot, name = @name, meaning = @meaning, kind = @kind, requires = @requires,
         incompatible = @incompatible, opposite = @opposite, rule = @rule, page_id = @page, hidden = @hidden,
         owner_id = @owner WHERE id = @id`,
      )
      .run({
        id,
        slot: b.slot,
        name: b.name,
        meaning: b.meaning,
        kind: b.kind ?? null,
        requires: json(b.requires),
        incompatible: JSON.stringify(b.incompatible),
        opposite: b.opposite ?? null,
        rule: b.rule ?? null,
        page: b.page ?? null,
        hidden: b.hidden ? 1 : 0,
        owner: b.owner ?? null,
      });
  }

  /** Delete a block and every pick of it; returns how many picks went with it. */
  deleteBlock(id: string): number {
    this.block(id);
    const n = (this.db.prepare("SELECT count(*) AS n FROM picks WHERE block = ?").get(id) as { n: number }).n;
    this.db.prepare("DELETE FROM blocks WHERE id = ?").run(id);
    return n;
  }

  /** How many picks use each block. */
  usage(): Record<string, number> {
    return Object.fromEntries(
      (
        this.db.prepare("SELECT block, count(*) AS n FROM picks GROUP BY block").all() as {
          block: string;
          n: number;
        }[]
      ).map((r) => [r.block, r.n]),
    );
  }

  /* ------------------------------- picks ----------------------------- */

  picks(where = "", params: unknown[] = []): BlockPick[] {
    return (
      this.db
        .prepare(`SELECT * FROM picks ${where} ORDER BY coalesce(valid_start, -9e18), rowid`)
        .all(...params) as (SpannedRow & {
        id: string;
        entry_id: string;
        slot: string;
        block: string;
        note: string | null;
        level: string | null;
      })[]
    ).map((r) => ({
      id: r.id,
      entry: r.entry_id,
      slot: r.slot,
      block: r.block,
      ...(r.note ? { note: r.note } : {}),
      ...(r.level ? { level: r.level } : {}),
      ...rowRange(r),
    }));
  }

  private insertPick(p: BlockPick): void {
    this.db
      .prepare(
        `INSERT INTO picks (id, entry_id, slot, block, note, level, valid_start, valid_end, start_span, end_span)
         VALUES (@id, @entry, @slot, @block, @note, @level, @valid_start, @valid_end, @start_span, @end_span)`,
      )
      .run({
        id: p.id,
        entry: p.entry,
        slot: p.slot,
        block: p.block,
        note: p.note ?? null,
        level: p.level ?? null,
        valid_start: p.valid?.start ?? null,
        valid_end: p.valid?.end ?? null,
        start_span: json(p.spans?.start),
        end_span: json(p.spans?.end),
      });
  }

  /** Refuse only what can never be right: a block that does not fit the slot, or a slot the entry lacks. */
  private pickFromInput(id: string, raw: PickInput): BlockPick {
    const input = PickInputSchema.parse(raw);
    this.h.requireEntry(input.entry, "Pick");
    const block = this.block(input.block);
    const slot = this.slots().find((s) => s.id === (input.slot ?? block.slot));
    if (!slot) throw new InputError(`No slot "${input.slot}"`);
    if (!fitsSlot(block, slot)) throw new InputError(`${block.name} does not go in ${slot.name}`);
    const info = this.h.info(input.entry);
    if (info && !slot.appliesTo.some((t) => this.h.typeIsA(info.type, t)))
      throw new InputError(`${info.title} has no ${slot.name} slot`);
    const time = this.h.parseTime(input.time, `${block.name} dates`);
    const level = input.level?.trim();
    if (level && !(slot.levels ?? []).includes(level))
      throw new InputError(
        slot.levels?.length
          ? `${slot.name} levels are ${slot.levels.join(", ")}`
          : `${slot.name} has no levels`,
      );
    return {
      id,
      entry: input.entry,
      slot: slot.id,
      block: block.id,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(level ? { level } : {}),
      ...(time ? { valid: time.valid, spans: time.spans } : {}),
    };
  }

  createPick(raw: PickInput): string {
    const id = ulid().toLowerCase();
    this.db.transaction(() => this.insertPick(this.pickFromInput(id, raw)))();
    return id;
  }

  updatePick(id: string, raw: PickInput): void {
    if (!this.picks("WHERE id = ?", [id]).length) throw new NotFoundError(`No pick "${id}"`);
    this.db.transaction(() => {
      const p = this.pickFromInput(id, raw);
      this.db.prepare("DELETE FROM picks WHERE id = ?").run(id);
      this.insertPick(p);
    })();
  }

  deletePick(id: string): void {
    if (this.db.prepare("DELETE FROM picks WHERE id = ?").run(id).changes === 0)
      throw new NotFoundError(`No pick "${id}"`);
  }

  /** Fill an entry's slots from a preset; returns the new pick ids. */
  applyPreset(entry: string, raw: ApplyPresetInput): string[] {
    const input = ApplyPresetSchema.parse(raw);
    const preset = this.presets().find((p) => p.id === input.preset);
    if (!preset) throw new NotFoundError(`No preset "${input.preset}"`);
    const ids: string[] = [];
    this.db.transaction(() => {
      for (const block of preset.blocks)
        ids.push(this.createPick({ entry, block, ...(input.time ? { time: input.time } : {}) }));
    })();
    return ids;
  }

  /**
   * "New faith from...": copy another entry's picks onto this one. With `at`, only the picks
   * the source has then, undated (or dated with `time`); without, every pick with its dates.
   */
  copyPicks(entry: string, raw: CopyPicksInput): string[] {
    const input = CopyPicksSchema.parse(raw);
    this.h.requireEntry(input.from, "Copy from");
    if (input.from === entry) throw new InputError("Pick another entry to copy from");
    // What the entry already holds is not copied again (a culture's kind).
    const has = new Set(this.picks("WHERE entry_id = ?", [entry]).map((p) => p.block));
    const source = this.picks("WHERE entry_id = ?", [input.from]).filter(
      (p) => (input.at === undefined || isValidAt(p.valid, input.at)) && !has.has(p.block),
    );
    const time = input.time ? this.h.parseTime(input.time, "Copy dates") : undefined;
    const ids: string[] = [];
    this.db.transaction(() => {
      for (const p of source) {
        const id = ulid().toLowerCase();
        const dated =
          input.at !== undefined
            ? time
              ? { valid: time.valid, spans: time.spans }
              : {}
            : { valid: p.valid, spans: p.spans };
        this.pickFromInput(id, { entry, block: p.block, slot: p.slot }); // checks the slot fits
        this.insertPick({
          id,
          entry,
          slot: p.slot,
          block: p.block,
          ...(p.note ? { note: p.note } : {}),
          ...(p.level ? { level: p.level } : {}),
          ...dated,
        } as BlockPick);
        ids.push(id);
      }
    })();
    return ids;
  }

  /* ------------------------- whole-world data ------------------------ */

  data(): BlockData {
    return { slots: this.slots(), blocks: this.blocks(), picks: this.picks(), presets: this.presets() };
  }

  insertAll(data: BlockData): void {
    this.addLibrary(data);
    for (const p of data.picks) this.insertPick(p);
  }

  /** Problems with picks, for the world or one entry. Warnings only. */
  issues(entry?: string): BlockIssue[] {
    const data = this.data();
    if (entry !== undefined) data.picks = data.picks.filter((p) => p.entry === entry);
    return checkPicks(
      data,
      (id) => this.h.info(id),
      (t, a) => this.h.typeIsA(t, a),
      (e, types, range) => this.h.coversPlaceType(e, types, range),
      (e, rule, range) => this.h.ruleBroken(e, rule, range),
    );
  }
}

type Pick3 = Pick<BlockData, "slots" | "blocks" | "presets">;
