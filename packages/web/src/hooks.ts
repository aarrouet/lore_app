import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import { api } from "./api.js";
import { type Cursor, dateContext, parseCursor } from "./time.js";

export function useWorldId(): string {
  return useParams().world!;
}

export function useWorld() {
  const id = useWorldId();
  return useQuery({ queryKey: ["world", id], queryFn: () => api.world(id) });
}

const storeKey = (world: string) => `lore.cursor.${world}`;

export interface CursorState {
  /** The date as typed, e.g. "1574" or "44 BC". */
  text: string;
  cursor: Cursor;
  /** "All dates" is on: show every entry and relation, whatever the date. */
  allDates: boolean;
  /** The moment to filter by: undefined when "All dates" is on or the date can't be read. */
  filterAt: number | undefined;
  setText: (text: string) => void;
  setAllDates: (on: boolean) => void;
  /** A path in this world that keeps the date and the switch. */
  to: (path: string) => string;
}

/**
 * The time cursor lives in the address (?at=1574, and ?all=1 for "All dates") so a page can be
 * bookmarked at a date. Without one, the last cursor used in this world is reused.
 */
export function useCursor(): CursorState {
  const world = useWorldId();
  const { data } = useWorld();
  const [params, setParams] = useSearchParams();
  const text = params.get("at") ?? localStorage.getItem(storeKey(world)) ?? "1";
  const allDates = params.get("all") === "1";
  const ctx = useMemo(() => (data ? dateContext(data.calendars, data.standardCalendarId) : null), [data]);
  const cursor: Cursor = ctx ? parseCursor(text, ctx) : { ok: false, error: "Loading calendars…" };
  const update = (change: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(window.location.search);
    change(next);
    setParams(next, { replace: true });
  };
  return {
    text,
    cursor,
    allDates,
    filterAt: !allDates && cursor.ok ? cursor.t : undefined,
    setText: (value) => {
      localStorage.setItem(storeKey(world), value);
      update((p) => p.set("at", value));
    },
    setAllDates: (on) =>
      update((p) => {
        if (on) p.set("all", "1");
        else p.delete("all");
      }),
    to: (path) => {
      const keep = new URLSearchParams({ at: text });
      if (allDates) keep.set("all", "1");
      return `/w/${encodeURIComponent(world)}${path}${path.includes("?") ? "&" : "?"}${keep}`;
    },
  };
}
