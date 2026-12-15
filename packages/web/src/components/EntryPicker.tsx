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
  types,
  prefer,
  allLabel,
  create,
}: {
  world: string;
  value?: string | null;
  onPick: (hit: SearchHit | null) => void;
  placeholder?: string;
  label?: string;
  clearOnPick?: boolean;
  /** Only offer entries that exist at this moment, and say how many others match. */
  at?: number;
  /** Only offer entries of these types (a language, a place); listed before anything is typed. */
  types?: string[];
  /** Offer only entries holding one of these blocks (burial grounds) until "show all" is ticked. */
  prefer?: string[];
  /** The "show all" box's text, e.g. "Show all places". */
  allLabel?: string;
  /** Offer to make a new entry from what was typed when none matches ("New language “Basque”"). */
  create?: { label: string; make: (title: string, exact: boolean) => Promise<SearchHit> };
}) {
  const [text, setText] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useDebounced(text.trim());
  const listId = useId();
  // Closing on blur waits a moment so a click on the list still lands; focusing again cancels it.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = () => {
    clearTimeout(blurTimer.current);
    setOpen(true);
  };
  // Show the picked entry by its title, not its id.
  const [known, setKnown] = useState<{ id: string; title: string } | null>(null);
  const { data: picked } = useQuery({
    queryKey: ["entry", world, value],
    queryFn: () => api.entry(world, value!),
    enabled: !!value && !clearOnPick && known?.id !== value,
    staleTime: 60_000,
  });
  const valueTitle = value ? (known?.id === value ? known.title : picked?.title) : undefined;
  if (value && valueTitle && text === value) setText(valueTitle);
  // Follow the value when the parent changes it (React's "adjust state on prop change" pattern).
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(value ? (valueTitle ?? value) : "");
  }
  const limited = !!types?.length || !!prefer?.length;
  const exactOnly = !!prefer?.length && !showAll;
  const only = { ...(types?.length ? { types } : {}), ...(exactOnly ? { blocks: prefer } : {}) };
  // A limited field lists what fits as soon as it is opened; the text it shows is a title, not a search.
  const typed = text.trim() !== "" && text !== valueTitle ? q : "";
  const { data, isFetched } = useQuery({
    queryKey: ["search", world, typed, at, only],
    queryFn: () => api.search(world, typed, limited && !typed ? 12 : 8, at, only),
    enabled: open && (typed.length > 0 || limited),
  });

  const hits = data?.hits ?? [];
  const hidden = data?.hidden ?? 0;
  const pick = (hit: SearchHit) => {
    setKnown({ id: hit.id, title: hit.title });
    onPick(hit);
    setText(clearOnPick ? "" : hit.title);
    setOpen(false);
  };
  const canCreate =
    !!create && typed.length > 0 && !hits.some((h) => h.title.toLowerCase() === typed.toLowerCase());
  const make = async () => {
    if (!create) return;
    setError(null);
    try {
      pick(await create.make(typed, exactOnly));
    } catch (ex) {
      setError((ex as Error).message);
    }
  };

  return (
    <div className="picker">
      <input
        type="search"
        aria-label={label ?? placeholder}
        role="combobox"
        aria-expanded={open && (hits.length > 0 || canCreate)}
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
          } else if (e.key === "Enter" && open && canCreate) {
            e.preventDefault();
            void make();
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {!!prefer?.length && (
        <label className="picker-all">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{" "}
          {allLabel ?? "Show all"}
        </label>
      )}
      {error && <span className="error">{error}</span>}
      {open && isFetched && hits.length === 0 && !canCreate && (typed.length > 0 || limited) && (
        <ul className="picker-list" role="listbox" id={listId}>
          <li className="muted" aria-disabled="true">
            {hidden > 0
              ? `Nothing matching “${typed}” exists at this date (${hidden} at other dates: tick “All dates”).`
              : typed
                ? `No entry matches “${typed}”.`
                : create
                  ? `None yet: type a name to make one.`
                  : `None yet.`}
          </li>
        </ul>
      )}
      {open && (hits.length > 0 || canCreate) && (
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
          {canCreate && (
            <li
              role="option"
              aria-selected={hits.length === 0}
              className={`picker-create${hits.length === 0 ? " active" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                void make();
              }}
            >
              + {create!.label} “{typed}”
            </li>
          )}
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
