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
  /* 4: people: start and end kinds, parentages, partnerships, bonds, role links */ `
  ALTER TABLE entries ADD COLUMN start_kind TEXT NOT NULL DEFAULT 'date'
    CHECK (start_kind IN ('date', 'beginning'));
  ALTER TABLE entries ADD COLUMN end_kind TEXT NOT NULL DEFAULT 'date'
    CHECK (end_kind IN ('date', 'still', 'unknown', 'before'));
  UPDATE entries SET end_kind = 'still' WHERE time_end IS NULL;

  INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort)
    SELECT 'person', 'gender', 'Gender', 'choice', 1, '["Male","Female","Neutral","Other","Unknown"]', 4
    WHERE EXISTS (SELECT 1 FROM entry_types WHERE id = 'person');
  INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort)
    SELECT 'person', 'fate', 'Fate', 'choice', 1,
      '["Alive","Missing","Presumed dead","Dead","Undead","Ascended","Imprisoned"]', 5
    WHERE EXISTS (SELECT 1 FROM entry_types WHERE id = 'person');
  INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort)
    SELECT 'person', 'death_cause', 'Cause of death', 'choice', 0,
      '["Natural","Illness","Killed","Executed","Accident","Suicide","Sacrificed","Unknown","Other"]', 6
    WHERE EXISTS (SELECT 1 FROM entry_types WHERE id = 'person');
  INSERT OR IGNORE INTO field_defs (type, key, label, kind, time_varying, options, sort)
    SELECT 'person', 'death_place', 'Place of death', 'entry', 0, NULL, 7
    WHERE EXISTS (SELECT 1 FROM entry_types WHERE id = 'person');

  CREATE TABLE unnamed_parents (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    gender TEXT
  );

  CREATE TABLE parentages (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES entries(id) ON DELETE CASCADE,
    unnamed_id TEXT REFERENCES unnamed_parents(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    legitimacy TEXT NOT NULL DEFAULT '[]',
    separation TEXT,
    knowledge TEXT NOT NULL DEFAULT 'known',
    note TEXT,
    override TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT,
    CHECK ((parent_id IS NULL) <> (unnamed_id IS NULL))
  );
  CREATE INDEX parentages_child ON parentages(child_id);
  CREATE INDEX parentages_parent ON parentages(parent_id);
  CREATE INDEX parentages_unnamed ON parentages(unnamed_id);

  CREATE TABLE partnerships (
    id TEXT PRIMARY KEY,
    a_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    b_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    forms TEXT NOT NULL,
    arrangement TEXT,
    end_reason TEXT,
    recognised_by TEXT NOT NULL DEFAULT 'both',
    event_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    knowledge TEXT NOT NULL DEFAULT 'known',
    note TEXT,
    override TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX partnerships_a ON partnerships(a_id);
  CREATE INDEX partnerships_b ON partnerships(b_id);

  CREATE TABLE bonds (
    id TEXT PRIMARY KEY,
    a_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    b_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    note TEXT,
    twin TEXT,
    UNIQUE (a_id, b_id)
  );
  CREATE INDEX bonds_b ON bonds(b_id);

  CREATE TABLE bond_phases (
    id INTEGER PRIMARY KEY,
    bond_id TEXT NOT NULL REFERENCES bonds(id) ON DELETE CASCADE,
    layer TEXT NOT NULL CHECK (layer IN ('attitude', 'sentiment', 'informal')),
    dir TEXT NOT NULL CHECK (dir IN ('ab', 'ba', 'both')),
    at INTEGER,
    span TEXT,
    value TEXT NOT NULL,
    event_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    note TEXT
  );
  CREATE INDEX bond_phases_bond ON bond_phases(bond_id);

  CREATE TABLE cohabitations (
    id INTEGER PRIMARY KEY,
    bond_id TEXT NOT NULL REFERENCES bonds(id) ON DELETE CASCADE,
    place_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX cohabitations_bond ON cohabitations(bond_id);

  CREATE TABLE role_links (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    holder_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    other_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    note TEXT,
    override TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX role_links_holder ON role_links(holder_id);
  CREATE INDEX role_links_other ON role_links(other_id);

  CREATE TABLE kin_hidden (
    person_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    other_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    PRIMARY KEY (person_id, other_id)
  );

  CREATE TABLE dismissed_warnings (
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    PRIMARY KEY (entry_id, key)
  );

  CREATE TABLE suggestion_choices (
    a_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    b_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cohabitation', 'neighbour')),
    choice TEXT NOT NULL CHECK (choice IN ('accepted', 'rejected')),
    PRIMARY KEY (a_id, b_id, kind)
  );
  `,
  /* 5: territory: layers, zones (parts of a place) and coverages (what covers a place) */ `
  CREATE TABLE layers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    holder_types TEXT NOT NULL DEFAULT '[]',
    strengths TEXT NOT NULL,
    adds_up INTEGER NOT NULL DEFAULT 0,
    inherits INTEGER NOT NULL DEFAULT 1,
    exclusive TEXT NOT NULL DEFAULT '[]',
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE zones (
    id TEXT PRIMARY KEY,
    place_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    note TEXT
  );
  CREATE INDEX zones_place ON zones(place_id);

  CREATE TABLE coverages (
    id TEXT PRIMARY KEY,
    layer TEXT NOT NULL REFERENCES layers(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    zone_id TEXT REFERENCES zones(id) ON DELETE CASCADE,
    holder_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    strength TEXT NOT NULL,
    share REAL CHECK (share IS NULL OR (share >= 0 AND share <= 100)),
    certainty TEXT NOT NULL DEFAULT 'certain'
      CHECK (certainty IN ('certain', 'claimed', 'believed', 'disputed')),
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX coverages_place ON coverages(place_id, layer);
  CREATE INDEX coverages_holder ON coverages(holder_id, layer);
  CREATE INDEX coverages_zone ON coverages(zone_id);
  `,
  /* 6: polities: members with standings, reigns, offices and subject links */ `
  CREATE TABLE memberships (
    id TEXT PRIMARY KEY,
    polity_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    standing TEXT NOT NULL,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX memberships_polity ON memberships(polity_id);
  CREATE INDEX memberships_member ON memberships(member_id);

  CREATE TABLE reigns (
    id TEXT PRIMARY KEY,
    polity_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    title TEXT,
    how TEXT,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX reigns_polity ON reigns(polity_id);
  CREATE TABLE reign_rulers (
    reign_id TEXT NOT NULL REFERENCES reigns(id) ON DELETE CASCADE,
    ruler_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (reign_id, ruler_id)
  );
  CREATE INDEX reign_rulers_ruler ON reign_rulers(ruler_id);

  CREATE TABLE offices (
    id TEXT PRIMARY KEY,
    polity_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    office TEXT NOT NULL,
    holder_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX offices_polity ON offices(polity_id);
  CREATE INDEX offices_holder ON offices(holder_id);

  CREATE TABLE subject_links (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    overlord_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    obligation TEXT NOT NULL DEFAULT 'normal' CHECK (obligation IN ('low', 'normal', 'high')),
    terms TEXT,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX subject_links_subject ON subject_links(subject_id);
  CREATE INDEX subject_links_overlord ON subject_links(overlord_id);
  `,
  /* 7: the block library: slots, blocks, dated picks, presets */ `
  CREATE TABLE slots (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applies_to TEXT NOT NULL,
    grp TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('one', 'many')),
    soft_limit INTEGER,
    from_slots TEXT NOT NULL DEFAULT '[]',
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE blocks (
    id TEXT PRIMARY KEY,
    slot TEXT NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    meaning TEXT NOT NULL DEFAULT '',
    kind TEXT,
    icon TEXT,
    requires TEXT,
    incompatible TEXT NOT NULL DEFAULT '[]',
    opposite TEXT,
    rule TEXT,
    page_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    hidden INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX blocks_slot ON blocks(slot);
  CREATE TABLE picks (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    slot TEXT NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
    block TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    note TEXT,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX picks_entry ON picks(entry_id);
  CREATE INDEX picks_block ON picks(block);
  CREATE TABLE presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    meaning TEXT NOT NULL DEFAULT '',
    applies_to TEXT NOT NULL,
    blocks TEXT NOT NULL
  );
  `,
  /* 8: a new transition kind, syncretism (a faith blending others that carry on) */ `
  CREATE TABLE transitions_new (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN
      ('split', 'breakaway', 'absorption', 'merger', 'succession', 'partition', 'dissolution', 'syncretism')),
    valid_start INTEGER NOT NULL,
    valid_end INTEGER,
    span TEXT,
    event_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
    note TEXT
  );
  INSERT INTO transitions_new SELECT id, kind, valid_start, valid_end, span, event_id, note FROM transitions;
  CREATE TABLE transition_sides_new (
    transition_id TEXT NOT NULL REFERENCES transitions_new(id) ON DELETE CASCADE,
    side TEXT NOT NULL CHECK (side IN ('before', 'after')),
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    note TEXT,
    sort INTEGER NOT NULL,
    PRIMARY KEY (transition_id, side, entry_id)
  );
  INSERT INTO transition_sides_new SELECT transition_id, side, entry_id, note, sort FROM transition_sides;
  DROP TABLE transition_sides;
  DROP TABLE transitions;
  ALTER TABLE transitions_new RENAME TO transitions;
  ALTER TABLE transition_sides_new RENAME TO transition_sides;
  CREATE INDEX transitions_time ON transitions(valid_start);
  CREATE INDEX transition_sides_entry ON transition_sides(entry_id);
  `,
  /* 9: banks: slots that open with a nature, calling or form, levels, author-only slots,
     defaults, slots that do not flow down the tree;
     blocks owned by an entry and suggested by others; a level on a pick; fields that open
     with a block */ `
  ALTER TABLE slots ADD COLUMN when_blocks TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE slots ADD COLUMN levels TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE slots ADD COLUMN author_only INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE slots ADD COLUMN default_block TEXT;
  ALTER TABLE slots ADD COLUMN inherit INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE blocks ADD COLUMN owner_id TEXT REFERENCES entries(id) ON DELETE CASCADE;
  ALTER TABLE blocks ADD COLUMN suggested_with TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE picks ADD COLUMN level TEXT;
  ALTER TABLE field_defs ADD COLUMN when_blocks TEXT NOT NULL DEFAULT '[]';
  `,
  /* 10: what an entry field links to (a language, a place), and what fits it exactly */ `
  ALTER TABLE field_defs ADD COLUMN targets TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE field_defs ADD COLUMN prefer TEXT NOT NULL DEFAULT '[]';
  `,
  /* 11: a landholding's rights and duties */ `
  ALTER TABLE coverages ADD COLUMN terms TEXT NOT NULL DEFAULT '[]';
  `,
  /* 12: research tags: an entry tagged with another (Catherine de' Medici with Paris), dated */ `
  CREATE TABLE research_tags (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    valid_start INTEGER, valid_end INTEGER, start_span TEXT, end_span TEXT
  );
  CREATE INDEX research_tags_entry ON research_tags(entry_id);
  CREATE INDEX research_tags_target ON research_tags(target_id);
  `,
  /* 13: importance on ten levels, insignificant to cosmic (the old column keeps 1-5 stars) */ `
  ALTER TABLE entries ADD COLUMN level INTEGER NOT NULL DEFAULT 5 CHECK (level BETWEEN 1 AND 10);
  UPDATE entries SET level = CASE importance WHEN 1 THEN 2 WHEN 2 THEN 4 WHEN 3 THEN 5 WHEN 4 THEN 7 ELSE 9 END;
  `,
  /* 14: events: who and what took part (with roles and sides), named sides, and the changes they explain */ `
  CREATE TABLE event_parts (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    part TEXT NOT NULL CHECK (part IN ('participant', 'place', 'thing')),
    role TEXT,
    side TEXT,
    outcome TEXT,
    note TEXT,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX event_parts_event ON event_parts(event_id);
  CREATE INDEX event_parts_entry ON event_parts(entry_id);

  CREATE TABLE event_sides (
    event_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    result TEXT,
    forces INTEGER,
    sort INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (event_id, name)
  );

  CREATE TABLE event_changes (
    event_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('coverage', 'reign', 'office', 'membership', 'pick', 'start', 'end')),
    row_id TEXT NOT NULL,
    PRIMARY KEY (kind, row_id)
  );
  CREATE INDEX event_changes_event ON event_changes(event_id);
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
export const SPANNED_TABLES = [
  "entry_aliases",
  "field_values",
  "relations",
  "placements",
  "parentages",
  "partnerships",
  "cohabitations",
  "role_links",
  "coverages",
  "memberships",
  "reigns",
  "offices",
  "subject_links",
  "picks",
  "research_tags",
] as const;
