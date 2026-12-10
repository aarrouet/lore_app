/** A search box that picks one entry. Used by the top bar and by entry fields in forms. */
import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type SearchHit, api } from "../api.js";

export function useDebounced<T>(value: T, ms = 150): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setV(value), ms);
    return () => clearTimeout(h);
  }, [value, ms]);
  return v;
}

export function EntryPicker({
  world,
  value,
  onPick,
  placeholder = "Search entries…",
  label,
  clearOnPick = false,
  at,
}: {
  world: string;
  value?: string | null;
  onPick: (hit: SearchHit | null) => void;
  placeholder?: string;
  label?: string;
  clearOnPick?: boolean;
  /** Only offer entries that exist at this moment, and say how many others match. */
  at?: number;
}) {
  const [text, setText] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim());
  const listId = useId();
  // Closing on blur waits a moment so a click on the list still lands; focusing again cancels it.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = () => {
    clearTimeout(blurTimer.current);
    setOpen(true);
  };
  // Follow the value when the parent changes it (React's "adjust state on prop change" pattern).
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(value ?? "");
  }
  const { data, isFetched } = useQuery({
    queryKey: ["search", world, q, at],
    queryFn: () => api.search(world, q, 8, at),
    enabled: open && q.length > 0,
  });

  const hits = data?.hits ?? [];
  const hidden = data?.hidden ?? 0;
  const pick = (hit: SearchHit) => {
    onPick(hit);
    setText(clearOnPick ? "" : hit.id);
    setOpen(false);
  };

  return (
    <div className="picker">
      <input
        type="search"
        aria-label={label ?? placeholder}
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          show();
          setActive(0);
          if (e.target.value === "" && !clearOnPick) onPick(null);
        }}
        onFocus={show}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, hits.length - 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          else if (e.key === "Enter" && open && hits[active]) {
            e.preventDefault();
            pick(hits[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && q.length > 0 && isFetched && hits.length === 0 && (
        <ul className="picker-list" role="listbox" id={listId}>
          <li className="muted" aria-disabled="true">
            {hidden > 0
              ? `Nothing matching “${q}” exists at this date (${hidden} at other dates: tick “All dates”).`
              : `No entry matches “${q}”.`}
          </li>
        </ul>
      )}
      {open && hits.length > 0 && (
        <ul className="picker-list" role="listbox" id={listId}>
          {hits.map((h, i) => (
            <li
              key={h.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? "active" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(h);
              }}
            >
              <strong>{h.title}</strong> <small>{h.type}</small>
              {h.summary && <div className="muted">{h.summary}</div>}
            </li>
          ))}
          {hidden > 0 && (
            <li className="muted hidden-count" aria-disabled="true">
              {hidden} more at other dates
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
