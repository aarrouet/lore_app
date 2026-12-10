/** Frame of a world: top bar with search and the time cursor, sidebar with entry types. */
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { countWithChildren, typeTree } from "../time.js";

export function WorldLayout() {
  const worldId = useWorldId();
  const { data: world, error } = useWorld();
  const { text, cursor, setText, to } = useCursor();
  const [draft, setDraft] = useState(text);
  const navigate = useNavigate();
  // Sidebar counts follow the date box.
  const t = cursor.ok ? cursor.t : undefined;
  const { data: countsAt } = useQuery({
    queryKey: ["counts", worldId, t],
    queryFn: () => api.counts(worldId, t),
    placeholderData: (prev) => prev,
  });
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
              onBlur={() => draft.trim() !== text && setText(draft.trim())}
              size={14}
            />
          </label>
          <span className={cursor.ok ? "muted" : "error"} data-testid="cursor-label">
            {cursor.ok ? cursor.label : cursor.error}
          </span>
        </form>
        <Link to={to("/new")} className="button">
          New entry
        </Link>
        <Link to={to("/calendars")}>Calendars</Link>
      </header>
      <div className="world-body">
        <nav className="sidebar" aria-label="Entry types">
          <NavLink to={to("/list")} end>
            All entries
          </NavLink>
          {typeTree(world.types).map(({ type, depth }) => {
            const n = countWithChildren(world.types, countsAt ?? world.counts, type.id);
            if (n === 0) return null;
            return (
              <Link
                key={type.id}
                to={to(`/list?type=${type.id}`)}
                style={{ paddingLeft: `${depth + 0.5}em` }}
              >
                {type.name} <small className="muted">{n}</small>
              </Link>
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
