/**
 * Loads fixture worlds (JSON files) into the core WorldData model.
 *
 * Fixture files use readable keys ("place:paris" is just "paris") and the
 * date text format from @lore/core (e.g. "julian:1453-05-29", "44 BC").
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  type CompiledCalendar,
  type DateTextContext,
  ACCESSIONS,
  IMPORTANCE_DEFAULT,
  IMPORTANCE_MAX,
  DEFAULT_BLOCKS,
  DEFAULT_PRESETS,
  DEFAULT_SLOTS,
  type Pick,
  CERTAINTIES,
  OBLIGATIONS,
  type PolityData,
  SUBJECT_KINDS,
  type Coverage,
  DEFAULT_FIELDS,
  DEFAULT_LAYERS,
  DEFAULT_RELATION_KINDS,
  type Zone,
  DEFAULT_TYPES,
  LEGACY_TYPES,
  guessEventKind,
  TRANSITION_KINDS,
  type Transition,
  needsStartDate,
  parseDate,
  type FieldValueRecord,
  FieldValueSchema,
  type RangeSpans,
  type Calendar,
  CalendarSchema,
  type Entry,
  type EventDetail,
  GREGORIAN_STANDARD,
  type Placement,
  type Relation,
  type ResearchTag,
  STATUSES,
  type TimeRange,
  WorldDataSchema,
  type WorldData,
  bodyFromMarkup,
  compileCalendar,
  extractMentions,
  parseRange,
} from "@lore/core";

const here = dirname(fileURLToPath(import.meta.url));
export const FIXTURES_DIR = join(here, "..");

const KeySchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "keys are lowercase words joined by dashes");

const EntryFixtureSchema = z
  .object({
    key: KeySchema,
    type: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().default(""),
    importance: z.number().int().min(1).max(IMPORTANCE_MAX).default(IMPORTANCE_DEFAULT),
    tags: z.array(z.string()).default([]),
    status: z.enum(STATUSES).default("canon"),
    time: z.string().optional(),
    aliases: z.array(z.object({ name: z.string().min(1), time: z.string().optional() }).strict()).default([]),
    parents: z.array(z.object({ key: KeySchema, time: z.string().optional() }).strict()).default([]),
    location: KeySchema.optional(),
    parent: KeySchema.optional(),
    participants: z
      .array(
        z
          .object({
            key: KeySchema,
            role: z.string().min(1),
            side: z.string().min(1).optional(),
            outcome: z.string().min(1).optional(),
          })
          .strict(),
      )
      .default([]),
    /** An event's other places, each with a role: theatre, origin, destination, route. */
    places: z.array(z.object({ key: KeySchema, role: z.string().min(1) }).strict()).default([]),
    /** The things and ideas an event created, destroyed, stole, found or enacted. */
    things: z.array(z.object({ key: KeySchema, role: z.string().min(1) }).strict()).default([]),
    /** Entries an event starts or ends (a Founding starts a city, a Death ends a person). */
    starts: z.array(KeySchema).default([]),
    ends: z.array(KeySchema).default([]),
    /** An event's named sides, each with its result. */
    sides: z
      .array(
        z
          .object({
            name: z.string().min(1),
            result: z.string().min(1).optional(),
            forces: z.number().int().nonnegative().optional(),
          })
          .strict(),
      )
      .default([]),
    causes: z.array(KeySchema).default([]),
    /** Page text; paragraphs separated by blank lines, links as [[key]] or [[key|label]]. */
    body: z.string().optional(),
    /** Infobox values: a plain value, or a list of values with time ranges. */
    fields: z
      .record(
        z.string(),
        z.union([
          FieldValueSchema,
          z.array(z.object({ value: FieldValueSchema, time: z.string().optional() }).strict()),
        ]),
      )
      .default({}),
  })
  .strict();
export type EntryFixture = z.infer<typeof EntryFixtureSchema>;

const RelationFixtureSchema = z
  .object({
    kind: z.string().min(1),
    from: KeySchema,
    to: KeySchema,
    time: z.string().optional(),
    role: z.string().optional(),
    note: z.string().optional(),
  })
  .strict();
export type RelationFixture = z.infer<typeof RelationFixtureSchema>;

const CoverageFixtureSchema = z
  .object({
    layer: z.string().min(1),
    place: KeySchema,
    holder: KeySchema,
    strength: z.string().min(1),
    /** A part of the place, by name ("Northern Netherlands"); the zone is created on first use. */
    zone: z.string().min(1).optional(),
    share: z.number().min(0).max(100).optional(),
    certainty: z.enum(CERTAINTIES).optional(),
    time: z.string().optional(),
    note: z.string().optional(),
    /** The event that explains this change (a conquest, a treaty). */
    event: KeySchema.optional(),
  })
  .strict();
export type CoverageFixture = z.infer<typeof CoverageFixtureSchema>;

const dated = { time: z.string().optional(), note: z.string().optional(), event: KeySchema.optional() };
/** governance.json: who ruled, who belonged, who held office, who stood under whom. */
const GovernanceFixtureSchema = z
  .object({
    reigns: z
      .array(
        z
          .object({
            polity: KeySchema,
            rulers: z.array(KeySchema).min(1),
            title: z.string().optional(),
            how: z.enum(ACCESSIONS).optional(),
            ...dated,
          })
          .strict(),
      )
      .default([]),
    members: z
      .array(
        z.object({ polity: KeySchema, member: KeySchema, standing: z.string().min(1), ...dated }).strict(),
      )
      .default([]),
    offices: z
      .array(z.object({ polity: KeySchema, office: z.string().min(1), holder: KeySchema, ...dated }).strict())
      .default([]),
    subjects: z
      .array(
        z
          .object({
            subject: KeySchema,
            overlord: KeySchema,
            kind: z.enum(SUBJECT_KINDS),
            obligation: z.enum(OBLIGATIONS).optional(),
            terms: z.string().optional(),
            time: z.string().optional(),
            note: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
type GovernanceFixture = z.infer<typeof GovernanceFixtureSchema>;

/** blocks.json: picks (a block in a slot, dated) or a whole preset on an entry. */
const PickFixtureSchema = z.union([
  z
    .object({
      entry: KeySchema,
      block: z.string().min(1),
      slot: z.string().min(1).optional(),
      time: z.string().optional(),
      note: z.string().optional(),
      /** One of the slot's levels: a skill's tier, an ambition's status. */
      level: z.string().optional(),
      /** The event that explains this pick (a conversion, a law passed). */
      event: KeySchema.optional(),
    })
    .strict(),
  z.object({ entry: KeySchema, preset: z.string().min(1), time: z.string().optional() }).strict(),
]);
type PickFixture = z.infer<typeof PickFixtureSchema>;

const TransitionSideFixture = z.union([KeySchema, z.object({ key: KeySchema, note: z.string() }).strict()]);
const TransitionFixtureSchema = z
  .object({
    kind: z.enum(TRANSITION_KINDS),
    /** A date such as "1993-01-01" or "julian:843-08-10". */
    date: z.string().min(1),
    before: z.array(TransitionSideFixture).default([]),
    after: z.array(TransitionSideFixture).default([]),
    event: KeySchema.optional(),
    note: z.string().optional(),
  })
  .strict();
export type TransitionFixture = z.infer<typeof TransitionFixtureSchema>;

/** research.json: research tags, an entry tagged with another entry, optionally dated. */
const ResearchFixtureSchema = z
  .object({ entry: KeySchema, tag: KeySchema, time: z.string().optional() })
  .strict();

const WorldFixtureSchema = z
  .object({
    name: z.string().min(1),
    levels: z.array(z.string().min(1)).min(1),
    calendars: z.array(
      z.union([z.object({ use: z.literal("gregorian-standard") }).strict(), CalendarSchema]),
    ),
  })
  .strict();

export interface LoadedWorld {
  data: WorldData;
  calendars: Map<string, CompiledCalendar>;
  dateContext: DateTextContext;
  /** Level folder each entry came from. */
  levelOf: Map<string, string>;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Error(`Cannot read ${path}: ${(err as Error).message}`, { cause: err });
  }
}

/** Load a fixture world. `upTo` stops after the named level (levels are nested, broad to narrow). */
export function loadFixtureWorld(worldDir: string, options: { upTo?: string } = {}): LoadedWorld {
  const world = WorldFixtureSchema.parse(readJson(join(worldDir, "world.json")));
  const calendarDefs: Calendar[] = world.calendars.map((c) => ("use" in c ? GREGORIAN_STANDARD : c));
  const calendars = new Map(calendarDefs.map((c) => [c.id, compileCalendar(c)]));
  const standard = calendarDefs.filter((c) => c.isStandard);
  if (standard.length !== 1)
    throw new Error(`A world needs exactly one standard calendar, found ${standard.length}`);
  const dateContext: DateTextContext = { calendars, defaultCalendarId: (standard[0] as Calendar).id };

  let levels = world.levels;
  if (options.upTo !== undefined) {
    const idx = levels.indexOf(options.upTo);
    if (idx === -1) throw new Error(`Unknown level "${options.upTo}"; levels are ${levels.join(", ")}`);
    levels = levels.slice(0, idx + 1);
  }

  const entryFixtures: { fixture: EntryFixture; level: string; file: string }[] = [];
  const relationFixtures: { fixture: RelationFixture; file: string }[] = [];
  const transitionFixtures: { fixture: TransitionFixture; file: string }[] = [];
  const coverageFixtures: { fixture: CoverageFixture; file: string }[] = [];
  const governanceFixtures: { fixture: GovernanceFixture; file: string }[] = [];
  const pickFixtures: { fixture: PickFixture; file: string }[] = [];
  const researchFixtures: { fixture: z.infer<typeof ResearchFixtureSchema>; file: string }[] = [];
  for (const level of levels) {
    const dir = join(worldDir, level);
    for (const file of readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()) {
      const raw = readJson(join(dir, file));
      // "blocks.json" or "religions.blocks.json": the part before the last dot names the kind.
      const kind = file
        .replace(/\.json$/, "")
        .split(".")
        .pop();
      if (kind === "governance") {
        const parsed = GovernanceFixtureSchema.safeParse(raw);
        if (!parsed.success) throw new Error(`${level}/${file}: ${parsed.error.message}`);
        governanceFixtures.push({ fixture: parsed.data, file: `${level}/${file}` });
        continue;
      }
      if (!Array.isArray(raw)) throw new Error(`${level}/${file} must contain a list`);
      raw.forEach((item, i) => {
        const where = `${level}/${file} item ${i}`;
        if (kind === "blocks") {
          const parsed = PickFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          pickFixtures.push({ fixture: parsed.data, file: where });
        } else if (kind === "coverages") {
          const parsed = CoverageFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          coverageFixtures.push({ fixture: parsed.data, file: where });
        } else if (kind === "transitions") {
          const parsed = TransitionFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          transitionFixtures.push({ fixture: parsed.data, file: where });
        } else if (kind === "research") {
          const parsed = ResearchFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          researchFixtures.push({ fixture: parsed.data, file: where });
        } else if (kind === "relations") {
          const parsed = RelationFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          relationFixtures.push({ fixture: parsed.data, file: where });
        } else {
          const parsed = EntryFixtureSchema.safeParse(item);
          if (!parsed.success) throw new Error(`${where}: ${parsed.error.message}`);
          entryFixtures.push({ fixture: parsed.data, level, file: where });
        }
      });
    }
  }

  const range = (
    text: string | undefined,
    where: string,
  ): { valid: TimeRange; spans: RangeSpans } | undefined => {
    if (text === undefined) return undefined;
    try {
      const parsed = parseRange(text, dateContext);
      return { valid: parsed.range, spans: { start: parsed.start, end: parsed.end } };
    } catch (err) {
      throw new Error(`${where}: ${(err as Error).message}`, { cause: err });
    }
  };

  const typeIds = new Set(DEFAULT_TYPES.map((t) => t.id));
  const typeParent = new Map(DEFAULT_TYPES.map((t) => [t.id, t.parent]));
  const isEventType = (type: string): boolean => {
    for (let t: string | undefined = type; t !== undefined; t = typeParent.get(t))
      if (t === "event") return true;
    return false;
  };
  const kindIds = new Set(DEFAULT_RELATION_KINDS.map((k) => k.id));

  const entries: Entry[] = [];
  const placements: Placement[] = [];
  const events: EventDetail[] = [];
  const relations: Relation[] = [];
  const fieldValues: FieldValueRecord[] = [];
  const levelOf = new Map<string, string>();
  const keys = new Set<string>();
  /** Changes events explain, from an "event" key on a coverage, reign, office, pick... */
  const changeRefs: {
    event: string;
    kind: EventDetail["changes"][number]["kind"];
    row: string;
    where: string;
  }[] = [];
  /** Picks an old type stands for: a Deity is Divine, a City a Settlement. */
  const legacyBlocks = new Map<string, readonly string[]>();

  for (const { fixture: f, level, file } of entryFixtures) {
    if (keys.has(f.key)) throw new Error(`${file}: duplicate key "${f.key}"`);
    keys.add(f.key);
    // Old types are shorthands: "city" is a Place of the Settlement form (see LEGACY_TYPES).
    const legacy = typeIds.has(f.type) ? undefined : LEGACY_TYPES[f.type];
    const type = legacy?.type ?? f.type;
    if (!typeIds.has(type)) throw new Error(`${file}: unknown type "${f.type}"`);
    if (legacy) legacyBlocks.set(f.key, legacy.blocks);
    else if (isEventType(type)) {
      // An event's kind is read off its title where it is clear ("Battle of Hastings").
      const guess = guessEventKind(f.title);
      if (guess) legacyBlocks.set(f.key, guess);
    }
    levelOf.set(f.key, level);
    let parsedTime: ReturnType<typeof parseRange> | undefined;
    try {
      parsedTime = f.time === undefined ? undefined : parseRange(f.time, dateContext);
    } catch (err) {
      throw new Error(`${file} (${f.key}) time: ${(err as Error).message}`, { cause: err });
    }
    if (needsStartDate(type, DEFAULT_TYPES) && parsedTime?.range.start == null)
      throw new Error(`${file} (${f.key}): in-world entries need a start date, e.g. "time": "1574.."`);
    const entry: Entry = {
      id: f.key,
      type,
      title: f.title,
      aliases: f.aliases.map((a) => ({ name: a.name, ...range(a.time, `${file} alias "${a.name}"`) })),
      summary: f.summary,
      importance: f.importance,
      tags: f.tags,
      status: f.status,
    };
    if (parsedTime) {
      entry.time = parsedTime.range;
      if (parsedTime.start) entry.timeStart = parsedTime.start;
      if (parsedTime.end) entry.timeEnd = parsedTime.end;
    }
    entries.push(entry);
    for (const p of f.parents) {
      placements.push({ entry: f.key, parent: p.key, ...range(p.time, `${file} parent ${p.key}`) });
    }
    for (const [field, raw] of Object.entries(f.fields)) {
      const list = Array.isArray(raw) ? raw : [{ value: raw }];
      for (const item of list) {
        fieldValues.push({
          entry: f.key,
          field,
          value: item.value,
          ...range(item.time, `${file} field ${field}`),
        });
      }
    }
    if (isEventType(type)) {
      const detail: EventDetail = {
        entry: f.key,
        parts: [
          ...f.participants.map((p) => ({
            entry: p.key,
            part: "participant" as const,
            role: p.role,
            ...(p.side ? { side: p.side } : {}),
            ...(p.outcome ? { outcome: p.outcome } : {}),
          })),
          ...f.places.map((p) => ({ entry: p.key, part: "place" as const, role: p.role })),
          ...f.things.map((p) => ({ entry: p.key, part: "thing" as const, role: p.role })),
        ],
        sides: f.sides,
        changes: [],
      };
      if (f.location) detail.location = f.location;
      if (f.parent) detail.parent = f.parent;
      events.push(detail);
    } else if (
      f.location ||
      f.parent ||
      f.participants.length ||
      f.causes.length ||
      f.places.length ||
      f.things.length ||
      f.starts.length ||
      f.ends.length ||
      f.sides.length
    ) {
      throw new Error(
        `${file}: only events can have a location, parent event, participants, places, things, sides, starts, ends or causes`,
      );
    }
    for (const k of f.starts)
      changeRefs.push({ event: f.key, kind: "start", row: k, where: `${file} starts` });
    for (const k of f.ends) changeRefs.push({ event: f.key, kind: "end", row: k, where: `${file} ends` });
    f.causes.forEach((c, i) =>
      relations.push({ id: `${f.key}#caused-${i}`, kind: "caused", from: f.key, to: c }),
    );
  }

  relationFixtures.forEach(({ fixture: r, file }, i) => {
    if (!kindIds.has(r.kind)) throw new Error(`${file}: unknown relation kind "${r.kind}"`);
    const rel: Relation = {
      id: `${r.kind}:${r.from}:${r.to}:${i}`,
      kind: r.kind,
      from: r.from,
      to: r.to,
      ...range(r.time, file),
    };
    if (r.role) rel.role = r.role;
    if (r.note) rel.note = r.note;
    relations.push(rel);
  });

  const missing = (key: string, where: string) => {
    if (!keys.has(key)) throw new Error(`${where} refers to unknown key "${key}"`);
  };
  const transitions: Transition[] = transitionFixtures.map(({ fixture: f, file }) => {
    let span;
    try {
      span = parseDate(f.date, dateContext);
    } catch (err) {
      throw new Error(`${file} date: ${(err as Error).message}`, { cause: err });
    }
    const side = (s: z.infer<typeof TransitionSideFixture>) => {
      const key = typeof s === "string" ? s : s.key;
      missing(key, file);
      return typeof s === "string" ? { entry: key } : { entry: key, note: s.note };
    };
    const before = f.before.map(side);
    const after = f.after.map(side);
    if (f.event) missing(f.event, file);
    return {
      id: `${f.kind}:${[...before, ...after].map((x) => x.entry).join("+")}`,
      kind: f.kind,
      valid: { start: span.start, end: span.end },
      span,
      before,
      after,
      ...(f.event ? { event: f.event } : {}),
      ...(f.note ? { note: f.note } : {}),
    };
  });
  const layerIds = new Set(DEFAULT_LAYERS.map((l) => l.id));
  const zones = new Map<string, Zone>();
  const slug = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const coverages: Coverage[] = coverageFixtures.map(({ fixture: f, file }, i) => {
    if (!layerIds.has(f.layer)) throw new Error(`${file}: unknown layer "${f.layer}"`);
    missing(f.place, file);
    missing(f.holder, file);
    let zone: string | undefined;
    if (f.zone) {
      zone = `${f.place}#${slug(f.zone)}`;
      if (!zones.has(zone)) zones.set(zone, { id: zone, place: f.place, name: f.zone });
    }
    const id = `${f.layer}:${f.place}:${f.holder}:${i}`;
    if (f.event) changeRefs.push({ event: f.event, kind: "coverage", row: id, where: file });
    return {
      id,
      layer: f.layer,
      place: f.place,
      ...(zone ? { zone } : {}),
      holder: f.holder,
      strength: f.strength,
      ...(f.share !== undefined ? { share: f.share } : {}),
      certainty: f.certainty ?? "certain",
      ...(f.note ? { note: f.note } : {}),
      ...range(f.time, file),
    };
  });
  const polity: PolityData = { memberships: [], reigns: [], offices: [], subjects: [] };
  for (const { fixture: g, file } of governanceFixtures) {
    const level = file.split("/")[0];
    const extra = (x: { note?: string | undefined; time?: string | undefined }, where: string) => ({
      ...(x.note ? { note: x.note } : {}),
      ...range(x.time, where),
    });
    g.reigns.forEach((r, i) => {
      const where = `${file} reign ${i}`;
      for (const k of [r.polity, ...r.rulers]) missing(k, where);
      const id = `reign:${r.polity}:${r.rulers.join("+")}:${level}-${i}`;
      if (r.event) changeRefs.push({ event: r.event, kind: "reign", row: id, where });
      polity.reigns.push({
        id,
        polity: r.polity,
        rulers: r.rulers,
        ...(r.title ? { title: r.title } : {}),
        ...(r.how ? { how: r.how } : {}),
        ...extra(r, where),
      });
    });
    g.members.forEach((m, i) => {
      const where = `${file} member ${i}`;
      missing(m.polity, where);
      missing(m.member, where);
      const id = `member:${m.polity}:${m.member}:${level}-${i}`;
      if (m.event) changeRefs.push({ event: m.event, kind: "membership", row: id, where });
      polity.memberships.push({
        id,
        polity: m.polity,
        member: m.member,
        standing: m.standing,
        ...extra(m, where),
      });
    });
    g.offices.forEach((o, i) => {
      const where = `${file} office ${i}`;
      missing(o.polity, where);
      missing(o.holder, where);
      const id = `office:${o.polity}:${o.holder}:${level}-${i}`;
      if (o.event) changeRefs.push({ event: o.event, kind: "office", row: id, where });
      polity.offices.push({
        id,
        polity: o.polity,
        office: o.office,
        holder: o.holder,
        ...extra(o, where),
      });
    });
    g.subjects.forEach((x, i) => {
      const where = `${file} subject ${i}`;
      missing(x.subject, where);
      missing(x.overlord, where);
      polity.subjects.push({
        id: `subject:${x.subject}:${x.overlord}:${level}-${i}`,
        subject: x.subject,
        overlord: x.overlord,
        kind: x.kind,
        obligation: x.obligation ?? "normal",
        ...(x.terms ? { terms: x.terms } : {}),
        ...extra(x, where),
      });
    });
  }
  const blockById = new Map(DEFAULT_BLOCKS.map((b) => [b.id, b]));
  const slotIds = new Set(DEFAULT_SLOTS.map((x) => x.id));
  const picks: Pick[] = [];
  pickFixtures.forEach(({ fixture: f, file }, i) => {
    missing(f.entry, file);
    const time = range(f.time, file);
    const blocks =
      "preset" in f
        ? (DEFAULT_PRESETS.find((p) => p.id === f.preset)?.blocks ??
          (() => {
            throw new Error(`${file}: unknown preset "${f.preset}"`);
          })())
        : [f.block];
    blocks.forEach((id, j) => {
      const block = blockById.get(id);
      if (!block) throw new Error(`${file}: unknown block "${id}"`);
      const slotId = "slot" in f && f.slot ? f.slot : block.slot;
      if (!slotIds.has(slotId)) throw new Error(`${file}: unknown slot "${slotId}"`);
      const pickId = `pick:${f.entry}:${id}:${i}-${j}`;
      if ("event" in f && f.event)
        changeRefs.push({ event: f.event, kind: "pick", row: pickId, where: file });
      picks.push({
        id: pickId,
        entry: f.entry,
        slot: slotId,
        block: id,
        ...("note" in f && f.note ? { note: f.note } : {}),
        ...("level" in f && f.level ? { level: f.level } : {}),
        ...time,
      });
    });
  });
  for (const p of placements) missing(p.parent, `Placement of ${p.entry}`);
  for (const e of events) {
    if (e.location) missing(e.location, `Location of ${e.entry}`);
    if (e.parent) missing(e.parent, `Parent event of ${e.entry}`);
  }
  for (const r of relations) {
    missing(r.from, `Relation ${r.id}`);
    missing(r.to, `Relation ${r.id}`);
  }
  const eventOf = new Map(events.map((e) => [e.entry, e]));
  for (const c of changeRefs) {
    const detail = eventOf.get(c.event);
    if (!detail) throw new Error(`${c.where}: "${c.event}" is not an event`);
    if (c.kind === "start" || c.kind === "end") missing(c.row, c.where);
    detail.changes.push({ kind: c.kind, row: c.row });
  }
  const researchTags: ResearchTag[] = researchFixtures.map(({ fixture: f, file }, i) => {
    missing(f.entry, file);
    missing(f.tag, file);
    return { id: `research:${f.entry}:${f.tag}:${i}`, entry: f.entry, target: f.tag, ...range(f.time, file) };
  });
  const titleOf = new Map(entries.map((e) => [e.id, e.title]));
  for (const { fixture: f } of entryFixtures) {
    if (f.body === undefined) continue;
    const body = bodyFromMarkup(f.body, (id) => titleOf.get(id));
    for (const id of extractMentions(body)) missing(id, `Body of ${f.key}`);
    const entry = entries.find((e) => e.id === f.key) as Entry;
    entry.body = body;
  }
  const fieldKeys = new Map(DEFAULT_FIELDS.map((d) => [`${d.type}:${d.key}`, d]));
  const typeOf = new Map(entries.map((e) => [e.id, e.type]));
  for (const v of fieldValues) {
    let def;
    for (let t: string | undefined = typeOf.get(v.entry); t !== undefined && !def; t = typeParent.get(t)) {
      def = fieldKeys.get(`${t}:${v.field}`);
    }
    if (!def) throw new Error(`Entry ${v.entry} has no field "${v.field}"`);
    if (def.kind === "entry") {
      if (typeof v.value !== "object") throw new Error(`Field ${v.entry}.${v.field} must link an entry`);
      missing(v.value.entry, `Field ${v.entry}.${v.field}`);
      // A language for Languages spoken, a place for Place of death.
      const target = typeOf.get(v.value.entry);
      if (
        def.targets?.length &&
        target !== undefined &&
        !def.targets.some((t) => {
          for (let x: string | undefined = target; x !== undefined; x = typeParent.get(x))
            if (x === t) return true;
          return false;
        })
      )
        throw new Error(
          `Field ${v.entry}.${v.field} links ${v.value.entry}, a ${target}: it takes ${def.targets.join(" or ")}`,
        );
    }
    if (def.kind === "number" && typeof v.value !== "number")
      throw new Error(`Field ${v.entry}.${v.field} must be a number`);
    if (def.kind === "choice" && !def.options?.includes(String(v.value))) {
      throw new Error(`Field ${v.entry}.${v.field}: "${String(v.value)}" is not one of its choices`);
    }
  }

  // Entries written with an old type get what it stands for (a City's form, map tier and shape),
  // where they pick nothing themselves.
  for (const e of entries) {
    const proposal = legacyBlocks.get(e.id);
    if (!proposal) continue;
    const used = new Set(picks.filter((p) => p.entry === e.id).map((p) => p.slot));
    for (const id of proposal) {
      const block = blockById.get(id)!;
      if (used.has(block.slot)) continue;
      picks.push({ id: `pick:${e.id}:${id}:type`, entry: e.id, slot: block.slot, block: id });
      used.add(block.slot);
    }
  }

  const data = WorldDataSchema.parse({
    name: world.name,
    calendars: calendarDefs,
    types: DEFAULT_TYPES,
    relationKinds: DEFAULT_RELATION_KINDS,
    fields: DEFAULT_FIELDS,
    fieldValues,
    entries,
    relations,
    placements,
    events,
    transitions,
    territory: { layers: DEFAULT_LAYERS, zones: [...zones.values()], coverages },
    polity,
    blocks: { slots: DEFAULT_SLOTS, blocks: DEFAULT_BLOCKS, picks, presets: DEFAULT_PRESETS },
    importanceScale: IMPORTANCE_MAX,
    researchTags,
  });
  return { data, calendars, dateContext, levelOf };
}

export const EARTH_DIR = join(FIXTURES_DIR, "earth");

/** The Earth test world. Levels: 1-world (more to come: europe, france, paris, notre-dame). */
export function loadEarth(options: { upTo?: string } = {}): LoadedWorld {
  return loadFixtureWorld(EARTH_DIR, options);
}
