/** Frame of a world: top bar with search and the time cursor, sidebar with entry types. */
import { useMemo, useRef, useState } from "react";
import { type Calendar, GROUP_TYPE_KINDS, compileCalendar, formatYear, toCalendarDate } from "@lore/core";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api.js";
import { useLibrary } from "../components/Blocks.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { countWithChildren, typeTree } from "../time.js";

export function WorldLayout() {
  const worldId = useWorldId();
  const { data: world, error } = useWorld();
  const { text, cursor, setText, to, allDates, setAllDates, filterAt } = useCursor();
  const [draft, setDraft] = useState(text);
  const navigate = useNavigate();
  // Sidebar counts follow the date unless "All dates" is on.
  const { data: countsAt } = useQuery({
    queryKey: ["counts", worldId, filterAt],
    queryFn: () => api.counts(worldId, filterAt),
    placeholderData: (prev) => prev,
  });
  // People by nature and places by form, listed under Person and Place.
  const { data: profileCounts } = useQuery({
    queryKey: ["counts", worldId, "profile", filterAt],
    queryFn: () => api.profileCounts(worldId, filterAt),
    placeholderData: (prev) => prev,
  });
  const { data: library } = useLibrary();
  const [shownText, setShownText] = useState(text);
  if (text !== shownText) {
    setShownText(text);
    setDraft(text);
  }

  if (error)
    return (
      <main className="error">
        {error.message} <Link to="/">Back to worlds</Link>
      </main>
    );
  if (!world) return <main>Loading…</main>;

  return (
    <div className="world">
      <header className="topbar">
        <Link to="/" title="All worlds">
          ◂ Worlds
        </Link>
        <Link to={to("")} className="world-title">
          {world.name}
        </Link>
        <EntryPicker
          world={worldId}
          at={filterAt}
          label="Search"
          placeholder="Search this world…"
          clearOnPick
          onPick={(hit) => hit && void navigate(to(`/e/${hit.id}`))}
        />
        <form
          className="cursor"
          onSubmit={(e) => {
            e.preventDefault();
            // Read the box itself: on a fast type-then-Enter, `draft` may not have re-rendered yet.
            const box = e.currentTarget.elements.namedItem("date") as HTMLInputElement | null;
            setText((box?.value ?? draft).trim());
          }}
        >
          <label>
            Date{" "}
            <input
              aria-label="Date"
              name="date"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Take the date on Enter directly, without relying on the browser submitting the form.
                if (e.key !== "Enter") return;
                e.preventDefault();
                setText(e.currentTarget.value.trim());
              }}
              onBlur={() => draft.trim() !== text && setText(draft.trim())}
              size={14}
            />
          </label>
          <span className={cursor.ok ? "muted" : "error"} data-testid="cursor-label">
            {cursor.ok ? cursor.label : cursor.error}
          </span>
          <label className="all-dates">
            <input type="checkbox" checked={allDates} onChange={(e) => setAllDates(e.target.checked)} /> All
            dates
          </label>
        </form>
        <Link to={to("/new")} className="button">
          New entry
        </Link>
        <Link to={to("/calendars")}>Calendars</Link>
      </header>
      <YearSlider
        calendars={world.calendars}
        standardCalendarId={world.standardCalendarId}
        span={world.span}
        t={cursor.ok ? cursor.t : null}
        disabled={allDates}
        onYear={(year) => setText(yearText(year))}
      />
      <div className="world-body">
        <nav className="sidebar" aria-label="Entry types">
          <NavLink to={to("/list")} end>
            All entries
          </NavLink>
          <NavLink to={to("/library")}>Block library</NavLink>
          {world.missingStart > 0 && (
            <Link to={to("/list?missing=1")} className="warning">
              Needs a start date <small>{world.missingStart}</small>
            </Link>
          )}
          {typeTree(world.types).map(({ type, depth }) => {
            // Religions are groups of the Faith kind: they are listed under it, not on their own.
            if (FAITH_TYPES.has(rootUnder(world.types, type.id, "group"))) return null;
            const n = countWithChildren(world.types, countsAt ?? world.counts, type.id);
            if (n === 0) return null;
            const slot =
              type.id === "person"
                ? "nature"
                : type.id === "place"
                  ? "form"
                  : type.id === "group"
                    ? "group-kind"
                    : type.id === "event"
                      ? "event-kind"
                      : null;
            const kinds = slot
              ? (library?.blocks ?? []).filter((b) => b.slot === slot && profileCounts?.[b.id])
              : [];
            return (
              <div key={type.id} className="sidebar-type">
                <Link to={to(`/list?type=${type.id}`)} style={{ paddingLeft: `${depth + 0.5}em` }}>
                  {type.name} <small className="muted">{n}</small>
                </Link>
                {kinds.map((b) => (
                  <div key={b.id}>
                    <Link
                      className="sidebar-kind"
                      to={to(`/list?type=${type.id}&block=${b.id}`)}
                      style={{ paddingLeft: `${depth + 1.5}em` }}
                    >
                      {b.name} <small className="muted">{profileCounts![b.id]}</small>
                    </Link>
                    {b.id === "kind-faith" &&
                      typeTree(world.types)
                        .filter((x) => FAITH_TYPES.has(rootUnder(world.types, x.type.id, "group")))
                        .map((x) => {
                          const m = countWithChildren(world.types, countsAt ?? world.counts, x.type.id);
                          return m === 0 ? null : (
                            <Link
                              key={x.type.id}
                              className="sidebar-kind"
                              to={to(`/list?type=${x.type.id}`)}
                              style={{ paddingLeft: `${depth + x.depth + 1.5}em` }}
                            >
                              {x.type.name} <small className="muted">{m}</small>
                            </Link>
                          );
                        })}
                  </div>
                ))}
              </div>
            );
          })}
        </nav>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/** Types that are groups of the Faith kind by nature (religions, their families and faiths). */
const FAITH_TYPES = new Set(Object.keys(GROUP_TYPE_KINDS));

/** The ancestor of a type just below `top` (a Faith's is Religion, under Group), or "". */
function rootUnder(
  types: readonly { id: string; parent?: string | null }[],
  id: string,
  top: string,
): string {
  let t = id;
  for (
    let p = types.find((x) => x.id === t)?.parent;
    p && p !== top;
    p = types.find((x) => x.id === t)?.parent
  )
    t = p;
  return types.find((x) => x.id === t)?.parent === top ? t : "";
}

/** A year as date text: astronomical year 0 is 1 BC. */
function yearText(year: number): string {
  return year <= 0 ? `${1 - year} BC` : String(year);
}

/**
 * The timeline slider: one step per year across the world's events. Arrow keys move a year;
 * the date box next to it takes exact days.
 */
function YearSlider({
  calendars,
  standardCalendarId,
  span,
  t,
  disabled,
  onYear,
}: {
  calendars: Calendar[];
  standardCalendarId: string;
  span: { start: number | null; end: number | null };
  t: number | null;
  disabled: boolean;
  onYear: (year: number) => void;
}) {
  const standard = useMemo(
    () => compileCalendar(calendars.find((c) => c.id === standardCalendarId) ?? calendars[0]!),
    [calendars, standardCalendarId],
  );
  const yearOf = (s: number) => toCalendarDate(s, standard).year;
  const current = t === null ? null : yearOf(t);
  let min = span.start === null ? (current ?? 0) - 100 : yearOf(span.start);
  let max = span.end === null ? (current ?? 0) + 100 : yearOf(span.end);
  if (current !== null) {
    min = Math.min(min, current);
    max = Math.max(max, current);
  }
  if (max <= min) max = min + 1;
  // Moving the thumb updates the label at once; the date itself follows on release or after a pause.
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? current ?? min;
  const commit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const label = (y: number) => formatYear(y, "bc-ad");

  return (
    <div className={`year-slider${disabled ? " disabled" : ""}`}>
      <span className="muted">{label(min)}</span>
      <input
        type="range"
        aria-label="Year"
        min={min}
        max={max}
        step={1}
        value={shown}
        disabled={disabled}
        onChange={(e) => {
          const y = Number(e.target.value);
          setDragging(y);
          clearTimeout(commit.current);
          commit.current = setTimeout(() => {
            onYear(y);
            setDragging(null);
          }, 150);
        }}
      />
      <span className="muted">{label(max)}</span>
      <span className="year-value">{label(shown)}</span>
    </div>
  );
}
