/** The time cursor: the moment every page is shown at, typed as date text such as "1574" or "44 BC". */
import {
  type Calendar,
  type DateTextContext,
  type EntryType,
  compileCalendar,
  formatSpan,
  parseDate,
} from "@lore/core";

export function dateContext(calendars: Calendar[], standardCalendarId: string): DateTextContext {
  return {
    calendars: new Map(calendars.map((c) => [c.id, compileCalendar(c)])),
    defaultCalendarId: standardCalendarId,
  };
}

export type Cursor = { ok: true; t: number; label: string } | { ok: false; error: string };

/** Read cursor text. The cursor sits at the start of what was typed: "1574" means 1 January 1574. */
export function parseCursor(text: string, ctx: DateTextContext): Cursor {
  try {
    const span = parseDate(text, ctx);
    return { ok: true, t: span.start, label: formatSpan(span, ctx, { yearStyle: "bc-ad" }) };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** A type and all its parents, nearest first: city, settlement, place. */
export function typeChain(types: readonly EntryType[], id: string): string[] {
  const byId = new Map(types.map((t) => [t.id, t]));
  const chain: string[] = [];
  for (
    let cur = byId.get(id);
    cur && !chain.includes(cur.id);
    cur = cur.parent ? byId.get(cur.parent) : undefined
  )
    chain.push(cur.id);
  return chain;
}

export function isA(types: readonly EntryType[], id: string, ancestor: string): boolean {
  return typeChain(types, id).includes(ancestor);
}

/** Types as a tree for the sidebar: roots first, each followed by its children, with depth. */
export function typeTree(types: readonly EntryType[]): { type: EntryType; depth: number }[] {
  const out: { type: EntryType; depth: number }[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const t of types.filter((x) => x.parent === parent)) {
      out.push({ type: t, depth });
      walk(t.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

/** Total entries of a type and its sub-types. */
export function countWithChildren(
  types: readonly EntryType[],
  counts: Record<string, number>,
  id: string,
): number {
  return types.filter((t) => isA(types, t.id, id)).reduce((n, t) => n + (counts[t.id] ?? 0), 0);
}
