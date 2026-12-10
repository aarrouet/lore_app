/** Typed calls to the local server. Every path starts with /api, which Vite proxies in development. */
import type {
  Calendar,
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
    updatedAt: string;
  };
  existsAtT: boolean;
  breadcrumb: Ref[];
  fields: {
    key: string;
    label: string;
    kind: string;
    timeVarying: boolean;
    current: Shown | null;
    history: (Shown & { current: boolean })[];
  }[];
  /** Relations that hold at the time cursor (both ends exist and the dates match). */
  relations: RelationView[];
  /** Every relation, whatever the date; `current` marks those that hold at the cursor. */
  allRelations: RelationView[];
  /** Events this entry took part in, or the participants of this event, oldest first. */
  participation: RelationView[];
  children: Ref[];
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

  counts: (world: string, t?: number) =>
    request<Record<string, number>>("GET", `${w(world)}/counts${t === undefined ? "" : `?t=${t}`}`),
  entries: (
    world: string,
    q: { type?: string; tag?: string; at?: number; limit?: number; offset?: number } = {},
  ) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") params.set(k, String(v));
    return request<{ items: EntrySummary[]; total: number }>("GET", `${w(world)}/entries?${params}`);
  },
  /** Search; with `at`, only among entries that exist then, and `hidden` counts the rest. */
  search: (world: string, q: string, limit = 10, at?: number) =>
    request<{ hits: SearchHit[]; hidden: number }>(
      "GET",
      `${w(world)}/search?q=${encodeURIComponent(q)}&limit=${limit}${at === undefined ? "" : `&at=${at}`}`,
    ),
  missingStart: (world: string) => request<EntrySummary[]>("GET", `${w(world)}/missing-start`),
  view: (world: string, id: string, t: number) => request<EntryView>("GET", `${e(world, id)}/view?t=${t}`),
  entry: (world: string, id: string) => request<EntryState & { id: string }>("GET", e(world, id)),
  createEntry: (world: string, input: EntryPatch & { id?: string; type: string; title: string }) =>
    request<{ id: string }>("POST", `${w(world)}/entries`, input),
  updateEntry: (world: string, id: string, patch: EntryPatch) =>
    request<EntryState & { id: string }>("PATCH", e(world, id), patch),
  deleteEntry: (world: string, id: string) => request<void>("DELETE", e(world, id)),
  revisions: (world: string, id: string) =>
    request<{ id: number; at: string }[]>("GET", `${e(world, id)}/revisions`),
  revision: (world: string, id: string, rev: number) =>
    request<EntryState>("GET", `${e(world, id)}/revisions/${rev}`),
  restore: (world: string, id: string, rev: number) =>
    request<EntryState>("POST", `${e(world, id)}/revisions/${rev}/restore`),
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
};
