/**
 * SQL schema of a world database (one SQLite file per world) and of the
 * registry that lists worlds. Migrations are numbered; `user_version` records
 * the last one applied.
 *
 * Every table that changes over time has `valid_start` / `valid_end` in
 * seconds (NULL = no limit) plus the typed dates as JSON (`start_span`,
 * `end_span`), which keep the calendar and precision for display and allow
 * re-encoding when a calendar is edited.
 */
import type Database from "better-sqlite3";

export const WORLD_MIGRATIONS: readonly string[] = [
  /* 1 */ `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE calendars (
    id TEXT PRIMARY KEY,
    definition TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE entry_types (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    family TEXT NOT NULL,
    parent TEXT REFERENCES entry_types(id)
  );

  CREATE TABLE field_defs (
    type TEXT NOT NULL REFERENCES entry_types(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    kind TEXT NOT NULL,
    time_varying INTEGER NOT NULL DEFAULT 0,
    options TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (type, key)
  );

  CREATE TABLE relation_kinds (
    id TEXT PRIMARY KEY,
    forward TEXT NOT NULL,
    reverse TEXT NOT NULL,
    category TEXT NOT NULL,
    symmetric INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE entries (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL REFERENCES entry_types(id),
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    body TEXT,
    body_text TEXT NOT NULL DEFAULT '',
    importance INTEGER NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5),
    status TEXT NOT NULL DEFAULT 'canon',
    time_start INTEGER,
    time_end INTEGER,
    time_start_span TEXT,
    time_end_span TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX entries_type ON entries(type);
  CREATE INDEX entries_time ON entries(time_start, time_end);
  CREATE INDEX entries_title ON entries(title COLLATE NOCASE);

  CREATE TABLE entry_aliases (
    id INTEGER PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX entry_aliases_entry ON entry_aliases(entry_id);

  CREATE TABLE entry_tags (
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (entry_id, tag)
  );
  CREATE INDEX entry_tags_tag ON entry_tags(tag);

  CREATE TABLE field_values (
    id INTEGER PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    field TEXT NOT NULL,
    value TEXT NOT NULL,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX field_values_entry ON field_values(entry_id, field);

  CREATE TABLE relations (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL REFERENCES relation_kinds(id),
    from_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    role TEXT,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX relations_from ON relations(from_id, kind);
  CREATE INDEX relations_to ON relations(to_id, kind);
  CREATE INDEX relations_time ON relations(valid_start, valid_end);

  CREATE TABLE placements (
    id INTEGER PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    parent_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX placements_entry ON placements(entry_id);
  CREATE INDEX placements_parent ON placements(parent_id);

  CREATE TABLE event_details (
    entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
    location_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    parent_event_id TEXT REFERENCES entries(id) ON DELETE SET NULL
  );
  CREATE INDEX event_details_location ON event_details(location_id);
  CREATE INDEX event_details_parent ON event_details(parent_event_id);

  CREATE TABLE mentions (
    from_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    PRIMARY KEY (from_id, to_id)
  );
  CREATE INDEX mentions_to ON mentions(to_id);

  CREATE TABLE revisions (
    id INTEGER PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  );
  CREATE INDEX revisions_entry ON revisions(entry_id, id);

  CREATE VIRTUAL TABLE entries_fts USING fts5(
    id UNINDEXED, title, aliases, summary, body_text,
    tokenize = 'unicode61 remove_diacritics 2'
  );
  `,
  /* 2: relation kinds are permanent (parent of) or lasting (friend of) */ `
  ALTER TABLE relation_kinds ADD COLUMN persistence TEXT NOT NULL DEFAULT 'lasting'
    CHECK (persistence IN ('permanent', 'lasting'));
  UPDATE relation_kinds SET persistence = 'permanent'
    WHERE id IN ('parent_of', 'sibling_of', 'born_in', 'created', 'caused', 'participated_in');
  `,
  /* 3: transitions link the end of entries to the start of others (splits, mergers...) */ `
  CREATE TABLE transitions (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL
      CHECK (kind IN ('split', 'breakaway', 'absorption', 'merger', 'succession', 'partition', 'dissolution')),
    valid_start INTEGER NOT NULL,
    valid_end INTEGER,
    span TEXT,
    event_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    note TEXT
  );
  CREATE INDEX transitions_time ON transitions(valid_start);

  CREATE TABLE transition_sides (
    transition_id TEXT NOT NULL REFERENCES transitions(id) ON DELETE CASCADE,
    side TEXT NOT NULL CHECK (side IN ('before', 'after')),
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    note TEXT,
    sort INTEGER NOT NULL,
    PRIMARY KEY (transition_id, side, entry_id)
  );
  CREATE INDEX transition_sides_entry ON transition_sides(entry_id);
  `,
];

export const REGISTRY_MIGRATIONS: readonly string[] = [
  /* 1 */ `
  CREATE TABLE worlds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'local',
    folder TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
];

export function migrate(db: Database.Database, migrations: readonly string[]): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v] as string);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

/** Tables whose rows carry a dated range with typed spans. */
export const SPANNED_TABLES = ["entry_aliases", "field_values", "relations", "placements"] as const;
