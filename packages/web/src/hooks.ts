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

/**
 * The time cursor lives in the address (?at=1574) so a page can be bookmarked at a date.
 * Without one, the last cursor used in this world is reused.
 */
export function useCursor(): {
  text: string;
  cursor: Cursor;
  setText: (text: string) => void;
  /** A path in this world that keeps the cursor. */
  to: (path: string) => string;
} {
  const world = useWorldId();
  const { data } = useWorld();
  const [params, setParams] = useSearchParams();
  const text = params.get("at") ?? localStorage.getItem(storeKey(world)) ?? "1";
  const ctx = useMemo(() => (data ? dateContext(data.calendars, data.standardCalendarId) : null), [data]);
  const cursor: Cursor = ctx ? parseCursor(text, ctx) : { ok: false, error: "Loading calendars…" };
  return {
    text,
    cursor,
    setText: (next) => {
      localStorage.setItem(storeKey(world), next);
      setParams(
        (p) => {
          p.set("at", next);
          return p;
        },
        { replace: true },
      );
    },
    to: (path) =>
      `/w/${encodeURIComponent(world)}${path}${path.includes("?") ? "&" : "?"}at=${encodeURIComponent(text)}`,
  };
}
