/** Typed calls to the local server. Every path starts with /api, which Vite proxies in development. */
import type {
  Accession,
  MemberKind,
  Obligation,
  SubjectKind,
  Attitude,
  EndKind,
  Knowledge,
  Legitimacy,
  ParentKind,
  PartnerForm,
  StartKind,
  Calendar,
  Certainty,
  Layer,
  EntryType,
  FieldDef,
  FieldValue,
  RelationKind,
  Transition,
  TransitionIssue,
  TransitionKind,
  TransitionRole,
} from "@lore/core";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export interface WorldInfo {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}
export interface WorldDetail extends WorldInfo {
  calendars: Calendar[];
  standardCalendarId: string;
  types: EntryType[];
  fields: FieldDef[];
  relationKinds: RelationKind[];
  counts: Record<string, number>;
  /** Years the date slider covers: first to last event. */
  span: { start: number | null; end: number | null };
  /** How many in-world entries still lack a start date. */
  missingStart: number;
  tags: { tag: string; count: number }[];
  /** Sentiment labels this world added to the default ones. */
  sentimentLabels: string[];
  /** Territory layers: political control, culture, religion... */
  layers: Layer[];
}
export interface EntrySummary {
  id: string;
  type: string;
  title: string;
  summary: string;
  importance: number;
  status: string;
}
/** An entry's research tags: added by hand (dated), and those that follow from its links. */
export interface ResearchTagsView {
  manual: { id: string; target: Ref; timeText: string; current: boolean }[];
  auto: { target: Ref; via: string[]; current: boolean }[];
}
export interface SearchHit extends EntrySummary {
  snippet: string;
}
export interface Ref {
  id: string;
  name: string;
  type: string;
}
export interface Shown {
  text: string;
  ref?: Ref;
  time: string | null;
}
export interface RelationView {
  id: string;
  kind: string;
  category: string;
  label: string;
  other: Ref;
  /** False when the other entry no longer (or not yet) exists, though the relation holds. */
  otherExists: boolean;
  role: string | null;
  note: string | null;
  /** Dates, clipped to the lifespans of both ends, e.g. "1526 – 1804". */
  time: string | null;
  current: boolean;
}
/** A transition as one entry's page shows it. Entries are named as they were at its date. */
export interface TransitionView {
  id: string;
  kind: TransitionKind;
  /** What it means for this entry: how it began, how it ended, or what it lost or gained. */
  role: TransitionRole;
  date: string | null;
  /** The date as editable text. */
  dateText: string;
  before: (Ref & { note: string | null })[];
  after: (Ref & { note: string | null })[];
  event: Ref | null;
  note: string | null;
}
export interface TransitionInput {
  kind: TransitionKind;
  date: string;
  before: { entry: string; note?: string }[];
  after: { entry: string; note?: string }[];
  event?: string | null;
  note?: string;
  syncDates?: boolean;
}
export interface TransitionResult {
  id: string;
  /** Date problems left after saving. */
  issues: TransitionIssue[];
  /** Entries whose dates were changed to agree. */
  changed: string[];
}
export interface EntryView {
  entry: {
    id: string;
    type: string;
    typeName: string;
    title: string;
    name: string;
    summary: string;
    body: unknown;
    importance: number;
    status: string;
    tags: string[];
    aliases: { name: string; time: string | null }[];
    time: string | null;
    startKind: StartKind;
    endKind: EndKind;
    updatedAt: string;
  };
  existsAtT: boolean;
  breadcrumb: Ref[];
  fields: {
    key: string;
    label: string;
    kind: string;
    timeVarying: boolean;
    /** The nature or calling this field belongs to (Undead, Clergy), if any. */
    section: string | null;
    current: Shown | null;
    history: (Shown & { current: boolean })[];
  }[];
  /** Relations that hold at the time cursor (both ends exist and the dates match). */
  relations: RelationView[];
  /** Every relation, whatever the date; `current` marks those that hold at the cursor. */
  allRelations: RelationView[];
  /** Events this entry took part in, or was a place or thing of, oldest first. */
  participation: LifeEventView[];
  /** An event's kind, participants by side, places, things, changes and warnings. */
  event: EventView | null;
  /** Places inside a place, or the branches and faiths of a religion. */
  children: Ref[];
  /** A religion family, religion or faith. */
  isFaith: boolean;
  events: (Ref & { date: string | null })[];
  location: Ref | null;
  parentEvent: Ref | null;
  subEvents: (Ref & { date: string | null })[];
  /** The transition this entry began with, and the one it ended with. */
  origin: TransitionView | null;
  fate: TransitionView | null;
  /** Breakaways it lost and entries it absorbed while it carried on. */
  changes: TransitionView[];
  lineage: { predecessors: (Ref & { date: string | null })[]; successors: (Ref & { date: string | null })[] };
  backlinks: Ref[];
  links: Record<string, { name: string; exists: boolean }>;
  /** Family, partners, bonds and roles; people only. */
  person: PersonView | null;
  /** What covers this place on each layer, its zones, and the places this entry covers. */
  territory: TerritoryView;
  /** Rulers, members, offices and subjects of a polity; reigns and standings of anyone. */
  polity: PolityView;
  /** Slots and dated picks: ethos, traditions, tenets, doctrines, laws, traits. */
  blocks: BlocksView | null;
}

/* -------------------------------- blocks ------------------------------ */

export interface BlockSummary {
  id: string;
  name: string;
  meaning: string;
  slot: string;
  kind: string | null;
  requires: string | null;
  conflicts: string[];
  rule: string | null;
  hidden: boolean;
  /** The entry defining this option (a faith's clergy ranks), if any. */
  owner: string | null;
  /** Offered first to entries holding one of these blocks. */
  suggestedWith: string[];
}
export interface PickView {
  id: string;
  block: BlockSummary;
  note: string | null;
  level: string | null;
  time: string | null;
  timeText: string;
  current: boolean;
  unmet: boolean;
}
export interface SlotView {
  slot: {
    id: string;
    name: string;
    mode: "one" | "many";
    softLimit: number | null;
    from: string[];
    levels: string[];
    authorOnly: boolean;
    /** The natures or callings this bank belongs to. */
    opensWith: string[];
  };
  /** What the entry has here when it picks nothing (Mortal). */
  default: BlockSummary | null;
  picks: PickView[];
  /** What the entry takes from its religion or family here, when it picks nothing itself. */
  inherited: { from: Ref; blocks: BlockSummary[] } | null;
}
export interface BlocksView {
  groups: { group: string; slots: SlotView[] }[];
  /** Blocks the entry holds at the date, defaults included. */
  held: string[];
  /** Names of the entries that define owned options. */
  owners: Record<string, string>;
  presets: { id: string; name: string; meaning: string; blocks: string[] }[];
  issues: { code: string; message: string; pick: string }[];
  kinds: string[];
  ref: Ref;
}
export interface LibraryBlock extends BlockSummary {
  incompatible: string[];
  opposite: string | null;
  page: string | null;
  used: number;
}
export interface Library {
  slots: {
    id: string;
    name: string;
    appliesTo: string[];
    group: string;
    mode: "one" | "many";
    softLimit?: number;
    from: string[];
    sort: number;
    when: string[];
    levels: string[];
    authorOnly: boolean;
    default?: string;
  }[];
  blocks: LibraryBlock[];
  presets: { id: string; name: string; meaning: string; appliesTo: string; blocks: string[] }[];
}
export interface BlockInput {
  name: string;
  meaning: string;
  slot: string;
  kind?: string;
  requires?: string;
  incompatible?: string[];
  opposite?: string | null;
  rule?: string | null;
  hidden?: boolean;
  owner?: string | null;
}
export interface CompareResult {
  a: Ref;
  b: Ref;
  rows: { slot: { id: string; name: string; group: string }; a: Ref2[]; b: Ref2[]; same: boolean }[];
}
type Ref2 = { id: string; name: string };

/* ------------------------------- polities ----------------------------- */

interface Dated {
  id: string;
  note: string | null;
  time: string | null;
  timeText: string;
  current: boolean;
}
export interface ReignView extends Dated {
  polity: Ref;
  rulers: Ref[];
  title: string | null;
  how: Accession | null;
}
export interface OfficeView extends Dated {
  polity: Ref;
  office: string;
  holder: Ref;
}
export interface MembershipView extends Dated {
  polity: Ref;
  member: Ref;
  kind: MemberKind;
  standing: string;
}
export interface SubjectLinkView extends Dated {
  subject: Ref;
  overlord: Ref;
  kind: SubjectKind;
  obligation: Obligation;
  terms: string | null;
}
export interface MemberGroup {
  kind: MemberKind;
  label: string;
  suggestions: string[];
  members: (MembershipView & { presence: { place: Ref; strength: string; share: number | null }[] })[];
}
export interface PolityView {
  isPolity: boolean;
  ruled: ReignView[];
  officesHeld: OfficeView[];
  standings: MembershipView[];
  issues: { code: string; message: string; row: string }[];
  polity: {
    reign: ReignView | null;
    reigns: ReignView[];
    offices: OfficeView[];
    members: MemberGroup[];
    overlords: SubjectLinkView[];
    subjects: SubjectLinkView[];
    throughSubjects: { place: Ref; via: Ref }[];
    lost: { place: Ref; until: string | null }[];
    factions: (Ref & { current: boolean; time: string | null })[];
  } | null;
  /** On a group: its members (people first) and offices, and the ranks its kind offers. */
  group: { ranks: string[]; offices: OfficeView[]; members: MemberGroup[] } | null;
}
interface DatedInput {
  note?: string;
  time?: string;
}
export interface ReignInput extends DatedInput {
  polity: string;
  rulers: string[];
  title?: string;
  how?: Accession | null;
}
export interface OfficeInput extends DatedInput {
  polity: string;
  office: string;
  holder: string;
}
export interface MembershipInput extends DatedInput {
  polity: string;
  member: string;
  standing: string;
}
export interface SubjectLinkInput extends DatedInput {
  subject: string;
  overlord: string;
  kind: SubjectKind;
  obligation?: Obligation;
  terms?: string;
}
export type PolityRow = "reigns" | "offices" | "memberships" | "subject-links";

/* ------------------------------ territory ----------------------------- */

export interface CoverageView {
  id: string;
  layer: string;
  layerName: string;
  place: Ref;
  zone: { id: string; name: string } | null;
  holder: Ref;
  holderExists: boolean;
  strength: string;
  share: number | null;
  certainty: Certainty;
  note: string | null;
  /** A landholding's rights and duties. */
  terms: { id: string; name: string }[];
  /** The typed dates, formatted; null means "while both exist". */
  time: string | null;
  /** The typed dates as text, for the edit form. */
  timeText: string;
  current: boolean;
  inheritedFrom: Ref | null;
}
export interface TerritoryView {
  isPlace: boolean;
  /** Layers this entry may hold places on. */
  holderLayers: string[];
  here: CoverageView[];
  allHere: CoverageView[];
  zones: { id: string; name: string; note: string | null }[];
  held: CoverageView[];
  issues: { code: string; message: string; coverages: string[] }[];
}
export interface CoverageInput {
  layer: string;
  place: string;
  zone?: string | null;
  newZone?: string;
  holder: string;
  strength: string;
  share?: number | null;
  certainty?: Certainty;
  note?: string;
  terms?: string[];
  time?: string;
}

/* ------------------------------- people ------------------------------- */

export interface PersonRef extends Ref {
  /** Alive at the date shown. Unnamed parents are "unnamed:<id>" with type "unnamed". */
  alive: boolean;
}
export interface AttitudePair {
  mine: string | null;
  theirs: string | null;
}
export interface ParentageInput {
  child: string;
  parent?: string;
  unnamed?: string;
  kind?: ParentKind;
  legitimacy?: { from?: string; value: Legitimacy }[];
  separation?: { kind: string; date?: string; event?: string } | null;
  knowledge?: Knowledge;
  note?: string;
  time?: string;
  override?: { fromA?: Attitude; fromB?: Attitude };
}
export interface PartnershipInput {
  a: string;
  b: string;
  forms: { from?: string; value: PartnerForm }[];
  arrangement?: string | null;
  endReason?: string | null;
  recognisedBy?: "both" | "a" | "b";
  event?: string | null;
  knowledge?: Knowledge;
  note?: string;
  time?: string;
  override?: { fromA?: Attitude; fromB?: Attitude };
}
export interface BondPhaseInput {
  layer: "attitude" | "sentiment" | "informal";
  dir: "ab" | "ba" | "both";
  from?: string;
  attitude?: Attitude | null;
  labels?: string[];
  holder?: "both" | "a" | "b";
  event?: string | null;
  note?: string;
}
export interface BondInput {
  a: string;
  b: string;
  note?: string;
  twin?: "identical" | "fraternal" | null;
  phases: BondPhaseInput[];
  cohabitations: { time?: string; place?: string | null; note?: string }[];
}
export interface RoleInput {
  kind: string;
  holder: string;
  other: string;
  note?: string;
  time?: string;
  override?: { fromA?: Attitude; fromB?: Attitude };
}
interface ParentageCommon {
  id: string;
  kind: ParentKind;
  kindLabel: string;
  knowledge: Knowledge;
  legitimacy: Legitimacy | null;
  legitimacyHistory: { date: string | null; value: Legitimacy }[];
  separation: { kind: string; date: string | null; event: Ref | null } | null;
  time: string | null;
  current: boolean;
  note: string | null;
  override: AttitudePair | null;
  /** Counts in the family view shown (truth, or what the world believes). */
  counted: boolean;
  edit: ParentageInput;
}
export interface RelativeView {
  other: PersonRef;
  word: string;
  group: "sibling" | "kin" | "in-law" | "step";
  siblingKind: string | null;
  twin: boolean;
  via: PersonRef[];
  state: "current" | "former" | "future";
  /** Has a bond with this person (attitude, feelings, notes). */
  pinned: boolean;
}
export interface PartnerView {
  id: string;
  n: number;
  other: PersonRef;
  word: string;
  form: PartnerForm;
  formLabel: string;
  forms: { date: string | null; value: string }[];
  arrangement: string | null;
  claimedBy: PersonRef | null;
  time: string | null;
  state: "current" | "former" | "future";
  endReason: string | null;
  annulled: boolean;
  event: Ref | null;
  knowledge: Knowledge;
  counted: boolean;
  note: string | null;
  override: AttitudePair | null;
  edit: PartnershipInput;
}
export interface BondView {
  id: string;
  other: PersonRef;
  kinship: string | null;
  informal: { labels: string[]; oneSided: string | null } | null;
  former: string[];
  attitude: AttitudePair;
  attitudeValue: { mine: Attitude | null; theirs: Attitude | null };
  sentiments: { mine: string[]; theirs: string[] };
  cohabiting: boolean;
  twin: "identical" | "fraternal" | null;
  note: string | null;
  timeline: { date: string | null; layer: string; text: string; note: string | null; event: Ref | null }[];
  edit: BondInput;
}
export interface RoleView {
  id: string;
  kind: string;
  group: string;
  label: string;
  other: PersonRef;
  time: string | null;
  current: boolean;
  note: string | null;
  override: AttitudePair | null;
  edit: RoleInput;
}
export interface PersonView {
  gender: string | null;
  startKind: StartKind;
  endKind: EndKind;
  age: number | null;
  ageAtDeath: number | null;
  alive: boolean;
  status: string[];
  birthOrder: string | null;
  birthYear: number | null;
  familyView: "truth" | "public";
  depth: number;
  parents: (ParentageCommon & { parent: PersonRef; word: string })[];
  children: {
    otherParent: PersonRef | null;
    children: (ParentageCommon & { child: PersonRef; word: string; illegitimate: boolean })[];
  }[];
  siblings: RelativeView[];
  kin: RelativeView[];
  inLaws: RelativeView[];
  steps: RelativeView[];
  hidden: PersonRef[];
  partners: PartnerView[];
  bonds: BondView[];
  roles: RoleView[];
  suggestions: {
    kind: "cohabitation" | "neighbour";
    other: PersonRef;
    place: Ref;
    otherPlace: Ref | null;
    from: number | null;
    to: number | null;
  }[];
  neighbours: PersonRef[];
  warnings: { key: string; message: string }[];
  dismissedCount: number;
}
export interface RelativeInput {
  relation: "parent" | "child" | "sibling";
  title: string;
  gender?: string;
  birth: string;
  parentKind?: ParentKind;
  siblingParents?: string[];
  copy?: { key: string; mode: "keep" | "clip" }[];
}
export interface Copyable {
  key: string;
  label: string;
  issue: null | "partial" | "none";
  targetTime: string | null;
}
/** The editable state of an entry. Dates are text such as "1519..1556" or "44 BC". */
export interface EntryState {
  type: string;
  title: string;
  summary: string;
  body: unknown;
  importance: number;
  status: string;
  tags: string[];
  time: string;
  startKind: StartKind;
  endKind: EndKind;
  aliases: { name: string; time?: string }[];
  fields: { field: string; value: FieldValue; time?: string }[];
  parents: { parent: string; time?: string }[];
  location: string | null;
  parentEvent: string | null;
}
export type EntryPatch = Partial<EntryState>;

const w = (world: string) => `/worlds/${encodeURIComponent(world)}`;
const e = (world: string, id: string) => `${w(world)}/entries/${encodeURIComponent(id)}`;

export const api = {
  worlds: () => request<WorldInfo[]>("GET", "/worlds"),
  createWorld: (name: string, template: "blank" | "earth") =>
    request<WorldInfo>("POST", "/worlds", { name, template }),
  importWorld: (file: unknown, name?: string) =>
    request<WorldInfo>("POST", "/worlds/import", { ...(file as object), ...(name ? { name } : {}) }),
  world: (id: string) => request<WorldDetail>("GET", w(id)),
  renameWorld: (id: string, name: string) => request<WorldInfo>("PATCH", w(id), { name }),
  duplicateWorld: (id: string) => request<WorldInfo>("POST", `${w(id)}/duplicate`, {}),
  deleteWorld: (id: string) => request<void>("DELETE", w(id)),
  exportUrl: (id: string) => `/api${w(id)}/export`,
  saveCalendar: (world: string, calendar: unknown, mode: "keep-labels" | "keep-moments") =>
    request<{ reencoded: number }>(
      "PUT",
      `${w(world)}/calendars/${encodeURIComponent((calendar as { id: string }).id)}`,
      { definition: calendar, mode },
    ),

  /** People per nature and places per form (block id to count). */
  profileCounts: (world: string, t?: number) =>
    request<Record<string, number>>("GET", `${w(world)}/counts/profile${t === undefined ? "" : `?t=${t}`}`),
  counts: (world: string, t?: number) =>
    request<Record<string, number>>("GET", `${w(world)}/counts${t === undefined ? "" : `?t=${t}`}`),
  entries: (
    world: string,
    q: {
      type?: string;
      tag?: string;
      at?: number;
      limit?: number;
      offset?: number;
      /** Blocks held: each item is "any of" (comma-separated), all items must match. */
      block?: string[];
      /** Research filter: inside, or tagged with something inside, any one of these entries. */
      within?: string[];
      title?: string;
    } = {},
  ) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) {
      if (Array.isArray(v)) for (const x of v) params.append(k, x);
      else if (v !== undefined && v !== "") params.set(k, String(v));
    }
    return request<{ items: EntrySummary[]; total: number }>("GET", `${w(world)}/entries?${params}`);
  },
  /** The whole list at once, each entry with its parents (for the nested list). */
  entryTree: (
    world: string,
    q: { type?: string; tag?: string; at?: number; block?: string[]; within?: string[]; title?: string } = {},
  ) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) {
      if (Array.isArray(v)) for (const x of v) params.append(k, x);
      else if (v !== undefined && v !== "") params.set(k, String(v));
    }
    return request<{ items: (EntrySummary & { parents: string[]; kinds: string[] })[]; total: number }>(
      "GET",
      `${w(world)}/entries/tree?${params}`,
    );
  },
  /** Everything an entry's page links to, each with how it is linked. */
  linked: (world: string, id: string) =>
    request<{ items: (EntrySummary & { via: string[] })[] }>(
      "GET",
      `${w(world)}/entries/${encodeURIComponent(id)}/linked`,
    ),
  /** Search; with `at`, only among entries that exist then, and `hidden` counts the rest. */
  search: (
    world: string,
    q: string,
    limit = 10,
    at?: number,
    only: { types?: string[]; blocks?: string[] } = {},
  ) =>
    request<{ hits: SearchHit[]; hidden: number }>(
      "GET",
      `${w(world)}/search?q=${encodeURIComponent(q)}&limit=${limit}${at === undefined ? "" : `&at=${at}`}${
        only.types?.length ? `&types=${only.types.join(",")}` : ""
      }${only.blocks?.length ? `&blocks=${only.blocks.join(",")}` : ""}`,
    ),
  missingStart: (world: string) => request<EntrySummary[]>("GET", `${w(world)}/missing-start`),
  view: (world: string, id: string, t: number, opts: { family?: "truth" | "public"; depth?: number } = {}) =>
    request<EntryView>(
      "GET",
      `${e(world, id)}/view?t=${t}${opts.family ? `&family=${opts.family}` : ""}${opts.depth ? `&depth=${opts.depth}` : ""}`,
    ),
  entry: (world: string, id: string) =>
    request<EntryState & { id: string; held: string[] }>("GET", e(world, id)),
  createEntry: (
    world: string,
    input: EntryPatch & { id?: string; type: string; title: string; kind?: string },
  ) => request<{ id: string }>("POST", `${w(world)}/entries`, input),
  updateEntry: (world: string, id: string, patch: EntryPatch) =>
    request<EntryState & { id: string }>("PATCH", e(world, id), patch),
  deleteEntry: (world: string, id: string) => request<void>("DELETE", e(world, id)),
  revisions: (world: string, id: string) =>
    request<{ id: number; at: string }[]>("GET", `${e(world, id)}/revisions`),
  revision: (world: string, id: string, rev: number) =>
    request<EntryState>("GET", `${e(world, id)}/revisions/${rev}`),
  restore: (world: string, id: string, rev: number) =>
    request<EntryState>("POST", `${e(world, id)}/revisions/${rev}/restore`),
  addEventPart: (world: string, event: string, input: EventPartInput) =>
    request<{ id: string }>("POST", `${e(world, event)}/event-parts`, input),
  updateEventPart: (world: string, id: string, input: EventPartInput) =>
    request<{ id: string }>("PUT", `${w(world)}/event-parts/${encodeURIComponent(id)}`, input),
  deleteEventPart: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/event-parts/${encodeURIComponent(id)}`),
  setEventSides: (world: string, event: string, sides: EventSideView[]) =>
    request<{ id: string }>("PUT", `${e(world, event)}/event-sides`, { sides }),
  changeCandidates: (world: string, event: string, t: number) =>
    request<{ items: ChangeCandidate[] }>("GET", `${e(world, event)}/event-changes/candidates?t=${t}`),
  linkChange: (world: string, event: string, change: { kind: string; row: string }) =>
    request<{ id: string }>("POST", `${e(world, event)}/event-changes`, change),
  unlinkChange: (world: string, event: string, change: { kind: string; row: string }) =>
    request<void>(
      "DELETE",
      `${e(world, event)}/event-changes/${change.kind}/${encodeURIComponent(change.row)}`,
    ),
  addRelation: (
    world: string,
    input: { kind: string; from: string; to: string; role?: string; note?: string; time?: string },
  ) => request<{ id: string }>("POST", `${w(world)}/relations`, input),
  deleteRelation: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/relations/${encodeURIComponent(id)}`),
  transitions: (world: string, entry?: string) =>
    request<Transition[]>(
      "GET",
      `${w(world)}/transitions${entry ? `?entry=${encodeURIComponent(entry)}` : ""}`,
    ),
  addTransition: (world: string, input: TransitionInput) =>
    request<TransitionResult>("POST", `${w(world)}/transitions`, input),
  updateTransition: (world: string, id: string, input: TransitionInput) =>
    request<TransitionResult>("PUT", `${w(world)}/transitions/${encodeURIComponent(id)}`, input),
  deleteTransition: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/transitions/${encodeURIComponent(id)}`),

  addParentage: (world: string, input: ParentageInput) =>
    request<{ id: string }>("POST", `${w(world)}/parentages`, input),
  updateParentage: (world: string, id: string, input: ParentageInput) =>
    request<{ id: string }>("PUT", `${w(world)}/parentages/${encodeURIComponent(id)}`, input),
  deleteParentage: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/parentages/${encodeURIComponent(id)}`),
  addUnnamedParent: (world: string, label: string, gender?: string) =>
    request<{ id: string }>("POST", `${w(world)}/unnamed-parents`, { label, ...(gender ? { gender } : {}) }),
  updateUnnamedParent: (world: string, id: string, label: string, gender?: string | null) =>
    request<{ id: string }>("PUT", `${w(world)}/unnamed-parents/${encodeURIComponent(id)}`, {
      label,
      gender,
    }),
  resolveUnnamedParent: (world: string, id: string, person: string) =>
    request<{ id: string }>("POST", `${w(world)}/unnamed-parents/${encodeURIComponent(id)}/resolve`, {
      person,
    }),
  addPartnership: (world: string, input: PartnershipInput) =>
    request<{ id: string }>("POST", `${w(world)}/partnerships`, input),
  updatePartnership: (world: string, id: string, input: PartnershipInput) =>
    request<{ id: string }>("PUT", `${w(world)}/partnerships/${encodeURIComponent(id)}`, input),
  deletePartnership: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/partnerships/${encodeURIComponent(id)}`),
  saveBond: (world: string, input: BondInput) => request<{ id: string }>("PUT", `${w(world)}/bonds`, input),
  deleteBond: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/bonds/${encodeURIComponent(id)}`),
  addRole: (world: string, input: RoleInput) => request<{ id: string }>("POST", `${w(world)}/roles`, input),
  updateRole: (world: string, id: string, input: RoleInput) =>
    request<{ id: string }>("PUT", `${w(world)}/roles/${encodeURIComponent(id)}`, input),
  deleteRole: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/roles/${encodeURIComponent(id)}`),
  linkSiblings: (world: string, id: string, other: string) =>
    request<{ id: string }>("POST", `${w(world)}/people/${encodeURIComponent(id)}/siblings`, { other }),
  setHidden: (world: string, id: string, other: string, hidden: boolean) =>
    request<void>("PUT", `${w(world)}/people/${encodeURIComponent(id)}/hidden/${encodeURIComponent(other)}`, {
      hidden,
    }),
  dismissWarning: (world: string, id: string, key: string, dismissed = true) =>
    request<void>("PUT", `${e(world, id)}/dismissed`, { key, dismissed }),
  chooseSuggestion: (
    world: string,
    id: string,
    input: {
      other: string;
      kind: "cohabitation" | "neighbour";
      choice: "accepted" | "rejected" | null;
      place?: string;
      time?: string;
    },
  ) => request<void>("PUT", `${w(world)}/people/${encodeURIComponent(id)}/suggestions`, input),
  previewRelative: (world: string, id: string, birth: string) =>
    request<Copyable[]>("POST", `${w(world)}/people/${encodeURIComponent(id)}/relatives/preview`, { birth }),
  createRelative: (world: string, id: string, input: RelativeInput) =>
    request<{ id: string }>("POST", `${w(world)}/people/${encodeURIComponent(id)}/relatives`, input),
  library: (world: string) => request<Library>("GET", `${w(world)}/library`),
  createBlock: (world: string, input: BlockInput) =>
    request<{ id: string }>("POST", `${w(world)}/blocks`, input),
  updateBlock: (world: string, id: string, input: BlockInput) =>
    request<{ id: string }>("PUT", `${w(world)}/blocks/${encodeURIComponent(id)}`, input),
  deleteBlock: (world: string, id: string) =>
    request<{ removedPicks: number }>("DELETE", `${w(world)}/blocks/${encodeURIComponent(id)}`),
  researchTags: (world: string, id: string, t?: number) =>
    request<ResearchTagsView>("GET", `${e(world, id)}/research-tags${t === undefined ? "" : `?t=${t}`}`),
  addResearchTag: (world: string, input: { entry: string; target: string; time?: string }) =>
    request<{ id: string }>("POST", `${w(world)}/research-tags`, input),
  deleteResearchTag: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/research-tags/${encodeURIComponent(id)}`),
  addPick: (
    world: string,
    input: { entry: string; block: string; slot?: string; time?: string; note?: string; level?: string },
  ) => request<{ id: string }>("POST", `${w(world)}/picks`, input),
  updatePick: (
    world: string,
    id: string,
    input: { entry: string; block: string; slot?: string; time?: string; note?: string; level?: string },
  ) => request<{ id: string }>("PUT", `${w(world)}/picks/${encodeURIComponent(id)}`, input),
  deletePick: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/picks/${encodeURIComponent(id)}`),
  applyPreset: (world: string, entry: string, preset: string, time?: string) =>
    request<{ ids: string[] }>("POST", `${e(world, entry)}/apply-preset`, {
      preset,
      ...(time ? { time } : {}),
    }),
  copyPicks: (world: string, entry: string, from: string, at?: number) =>
    request<{ ids: string[] }>("POST", `${e(world, entry)}/copy-picks`, {
      from,
      ...(at === undefined ? {} : { at }),
    }),
  compare: (world: string, a: string, b: string, t?: number) =>
    request<CompareResult>(
      "GET",
      `${w(world)}/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}${t === undefined ? "" : `&t=${t}`}`,
    ),
  savePolityRow: (
    world: string,
    kind: PolityRow,
    id: string | null,
    input: ReignInput | OfficeInput | MembershipInput | SubjectLinkInput,
  ) =>
    id
      ? request<{ id: string }>("PUT", `${w(world)}/${kind}/${encodeURIComponent(id)}`, input)
      : request<{ id: string }>("POST", `${w(world)}/${kind}`, input),
  deletePolityRow: (world: string, kind: PolityRow, id: string) =>
    request<void>("DELETE", `${w(world)}/${kind}/${encodeURIComponent(id)}`),
  addCoverage: (world: string, input: CoverageInput) =>
    request<{ id: string }>("POST", `${w(world)}/coverages`, input),
  updateCoverage: (world: string, id: string, input: CoverageInput) =>
    request<{ id: string }>("PUT", `${w(world)}/coverages/${encodeURIComponent(id)}`, input),
  deleteCoverage: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/coverages/${encodeURIComponent(id)}`),
  renameZone: (world: string, id: string, place: string, name: string) =>
    request<{ id: string }>("PUT", `${w(world)}/zones/${encodeURIComponent(id)}`, { place, name }),
  deleteZone: (world: string, id: string) =>
    request<void>("DELETE", `${w(world)}/zones/${encodeURIComponent(id)}`),
  promoteZone: (
    world: string,
    id: string,
    input: { type: string; kind?: string; title?: string; time?: string },
  ) => request<{ id: string }>("POST", `${w(world)}/zones/${encodeURIComponent(id)}/promote`, input),
  setSentiments: (world: string, labels: string[]) =>
    request<{ custom: string[] }>("PUT", `${w(world)}/sentiments`, { labels }),
};

export interface LifeEventView {
  id: string;
  part: "participant" | "place" | "thing";
  event: Ref;
  role: string | null;
  side: string | null;
  outcome: string | null;
  time: string | null;
  current: boolean;
}

export interface EventPartView {
  id: string;
  part: "participant" | "place" | "thing";
  entry: Ref;
  role: string | null;
  side: string | null;
  outcome: string | null;
  note: string | null;
}

export interface EventSideView {
  name: string;
  result?: string;
  forces?: number;
}

export interface EventPartInput {
  entry: string;
  part?: "participant" | "place" | "thing";
  role?: string;
  side?: string;
  outcome?: string;
  note?: string;
}

export interface ChangeCandidate {
  kind: string;
  row: string;
  text: string;
  date: string | null;
}

export interface EventView {
  kind: string | null;
  subkind: string | null;
  participants: EventPartView[];
  places: EventPartView[];
  things: EventPartView[];
  sides: EventSideView[];
  changes: (ChangeCandidate & { subject: Ref })[];
  warnings: string[];
  suggestions: { roles: string[]; placeRoles: string[]; thingRoles: string[]; sideResults: string[] };
}
