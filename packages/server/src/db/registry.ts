/**
 * The list of worlds (app.db) and their folders on disk:
 *
 *   <root>/app.db
 *   <root>/<world id>/world.db
 *   <root>/.trash/<world id>-<timestamp>/   deleted worlds, kept for recovery
 */
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { ulid } from "ulid";
import {
  DEFAULT_FIELDS,
  DEFAULT_LAYERS,
  DEFAULT_SLOTS,
  DEFAULT_BLOCKS,
  DEFAULT_PRESETS,
  EMPTY_PEOPLE,
  DEFAULT_RELATION_KINDS,
  DEFAULT_TYPES,
  GREGORIAN_STANDARD,
  type WorldData,
} from "@lore/core";
import { InputError, NotFoundError } from "../errors.js";
import { REGISTRY_MIGRATIONS, migrate } from "./schema.js";
import { WorldDb } from "./world-db.js";

export interface WorldInfo {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

interface WorldRow {
  id: string;
  name: string;
  owner_id: string;
  folder: string;
  created_at: string;
  updated_at: string;
}

const toInfo = (r: WorldRow): WorldInfo => ({
  id: r.id,
  name: r.name,
  ownerId: r.owner_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** What a brand-new blank world starts with. */
export function blankWorld(name: string): WorldData {
  return {
    name,
    calendars: [GREGORIAN_STANDARD],
    types: [...DEFAULT_TYPES],
    relationKinds: [...DEFAULT_RELATION_KINDS],
    fields: [...DEFAULT_FIELDS],
    fieldValues: [],
    entries: [],
    relations: [],
    transitions: [],
    people: EMPTY_PEOPLE,
    placements: [],
    events: [],
    territory: { layers: [...DEFAULT_LAYERS], zones: [], coverages: [] },
    polity: { memberships: [], reigns: [], offices: [], subjects: [] },
    researchTags: [],
    blocks: {
      slots: [...DEFAULT_SLOTS],
      blocks: [...DEFAULT_BLOCKS],
      picks: [],
      presets: [...DEFAULT_PRESETS],
    },
  };
}

export class WorldRegistry {
  readonly root: string;
  private readonly db: Database.Database;
  private readonly open = new Map<string, WorldDb>();

  constructor(root: string) {
    this.root = root;
    mkdirSync(root, { recursive: true });
    this.db = new Database(join(root, "app.db"));
    this.db.pragma("journal_mode = WAL");
    migrate(this.db, REGISTRY_MIGRATIONS);
  }

  close(): void {
    for (const w of this.open.values()) w.close();
    this.open.clear();
    this.db.close();
  }

  list(): WorldInfo[] {
    return (this.db.prepare("SELECT * FROM worlds ORDER BY updated_at DESC").all() as WorldRow[]).map(toInfo);
  }

  private row(id: string): WorldRow {
    const r = this.db.prepare("SELECT * FROM worlds WHERE id = ?").get(id) as WorldRow | undefined;
    if (!r) throw new NotFoundError(`No world "${id}"`);
    return r;
  }

  info(id: string): WorldInfo {
    return toInfo(this.row(id));
  }

  /** Open (and cache) a world's database. */
  world(id: string): WorldDb {
    let w = this.open.get(id);
    if (!w) {
      const r = this.row(id);
      w = WorldDb.open(join(this.root, r.folder, "world.db"));
      this.open.set(id, w);
    }
    return w;
  }

  /** Create a world from data (a blank template, a fixture world or an export). */
  create(data: WorldData, name = data.name): WorldInfo {
    const trimmed = name.trim();
    if (!trimmed) throw new InputError("A world needs a name");
    const id = ulid().toLowerCase();
    const folder = id;
    mkdirSync(join(this.root, folder), { recursive: true });
    const w = WorldDb.open(join(this.root, folder, "world.db"));
    try {
      w.importData({ ...data, name: trimmed });
    } catch (err) {
      w.close();
      rmSync(join(this.root, folder), { recursive: true, force: true });
      throw err;
    }
    this.open.set(id, w);
    const at = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO worlds (id, name, owner_id, folder, created_at, updated_at) VALUES (?, ?, 'local', ?, ?, ?)",
      )
      .run(id, trimmed, folder, at, at);
    return this.info(id);
  }

  rename(id: string, name: string): WorldInfo {
    const trimmed = name.trim();
    if (!trimmed) throw new InputError("A world needs a name");
    this.row(id);
    this.world(id).setMeta("name", trimmed);
    this.db
      .prepare("UPDATE worlds SET name = ?, updated_at = ? WHERE id = ?")
      .run(trimmed, new Date().toISOString(), id);
    return this.info(id);
  }

  touch(id: string): void {
    this.db.prepare("UPDATE worlds SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  }

  duplicate(id: string, name?: string): WorldInfo {
    const source = this.info(id);
    return this.create(this.world(id).exportData(), name ?? `${source.name} (copy)`);
  }

  /** Move the world's folder to the trash; it can be recovered by hand. */
  delete(id: string): void {
    const r = this.row(id);
    this.open.get(id)?.close();
    this.open.delete(id);
    const trash = join(this.root, ".trash");
    mkdirSync(trash, { recursive: true });
    const from = join(this.root, r.folder);
    if (existsSync(from)) renameSync(from, join(trash, `${r.folder}-${Date.now()}`));
    this.db.prepare("DELETE FROM worlds WHERE id = ?").run(id);
  }
}
