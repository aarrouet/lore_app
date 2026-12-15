import { type ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { type EntrySummary, api } from "../api.js";
import { useLibrary } from "../components/Blocks.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { typeTree } from "../time.js";

const PAGE = 50;

export function EntryList() {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { to, cursor, filterAt: at, allDates } = useCursor();
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? undefined;
  const tag = params.get("tag") ?? undefined;
  const page = Number(params.get("page") ?? 0);
  const missing = params.get("missing") === "1";
  /** Blocks held, from the banks: every parameter must match, commas inside one mean "either". */
  const held = params.getAll("block");
  /** Nested by parents (continents, then regions...) unless the flat list is asked for. */
  const [flat, setFlat] = useStoredFlag("lore.list.flat");
  const nested = !missing && !flat;
  /** Each entry can open what its page links to. Both choices stay from one list to the next. */
  const [linked, setLinked] = useStoredFlag("lore.list.linked");
  // The list follows the date unless "All dates" is on.
  const { data, error } = useQuery({
    enabled: !nested,
    queryKey: ["entries", world, type, tag, page, at, missing, held.join("|")],
    queryFn: async () => {
      if (!missing)
        return api.entries(world, {
          type,
          tag,
          at,
          limit: PAGE,
          offset: page * PAGE,
          ...(held.length ? { block: held } : {}),
        });
      const items = await api.missingStart(world);
      return { items, total: items.length };
    },
    placeholderData: (prev) => prev,
  });
  const typeName = (id: string) => info?.types.find((t) => t.id === id)?.name ?? id;
  const go = (p: number) =>
    setParams((x) => {
      x.set("page", String(p));
      return x;
    });

  return (
    <>
      <h1>
        {missing ? "Needs a start date" : type ? typeName(type) : tag ? `Tagged “${tag}”` : "All entries"}
      </h1>
      {!missing && <HeldFilter type={type} held={held} />}
      {!missing && (
        <p className="list-options">
          <label>
            <input type="checkbox" checked={nested} onChange={(e) => setFlat(!e.target.checked)} /> Nested by
            parent
          </label>{" "}
          <label>
            <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /> Show
            linked entries
          </label>
        </p>
      )}
      {nested && <NestedList type={type} tag={tag} at={at} held={held} linked={linked} />}
      {error && <p className="error">{error.message}</p>}
      {!nested && data && (
        <>
          <p className="muted" data-testid="list-count">
            {data.total} entries
            {missing
              ? " without a start date. Open one and fill in when it began."
              : allDates || !cursor.ok
                ? ", at any date"
                : ` that exist on ${cursor.label}`}
          </p>
          <ul className="entry-list">
            {data.items.map((e) => (
              <li key={e.id}>
                <Link to={to(`/e/${e.id}`)}>{e.title}</Link>{" "}
                <small className="muted">{typeName(e.type)}</small>
                {e.status !== "canon" && <small className={`status ${e.status}`}>{e.status}</small>}
                {e.summary && <div className="muted">{e.summary}</div>}
                {linked && <LinkedEntries id={e.id} />}
              </li>
            ))}
          </ul>
          <p>
            {page > 0 && <button onClick={() => go(page - 1)}>Previous</button>}{" "}
            {(page + 1) * PAGE < data.total && <button onClick={() => go(page + 1)}>Next</button>}
          </p>
        </>
      )}
    </>
  );
}

/**
 * Filter by what entries hold in their banks: any trait, nature, calling, estate... Each
 * filter must match (all Undead clergy who are Paranoid), at the date shown.
 */
function HeldFilter({ type, held }: { type: string | undefined; held: string[] }) {
  const { data: lib } = useLibrary();
  const { data: info } = useWorld();
  const [, setParams] = useSearchParams();
  const [slot, setSlot] = useState("");
  if (!lib || !info) return null;
  const isA = (t: string, anc: string): boolean => {
    for (let x: string | undefined = t; x; x = info.types.find((y) => y.id === x)?.parent)
      if (x === anc) return true;
    return false;
  };
  const slots = lib.slots.filter((s) => !type || s.appliesTo.some((a) => isA(type, a) || isA(a, type)));
  const name = (id: string) => lib.blocks.find((b) => b.id === id)?.name ?? id;
  const set = (next: string[]) =>
    setParams((x) => {
      x.delete("block");
      for (const b of next) x.append("block", b);
      x.set("page", "0");
      return x;
    });
  return (
    <div className="held-filter" aria-label="Filter by bank">
      {held.map((h, i) => (
        <span key={h} className="chip" data-testid="held-filter">
          {h.split(",").map(name).join(" or ")}{" "}
          <button
            className="link"
            aria-label={`Remove filter ${h}`}
            onClick={() => set(held.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </span>
      ))}
      <select aria-label="Filter by bank" value={slot} onChange={(e) => setSlot(e.target.value)}>
        <option value="">Filter by bank…</option>
        {slots.map((s) => (
          <option key={s.id} value={s.id}>
            {s.group}: {s.name}
          </option>
        ))}
      </select>
      {slot && (
        <select
          aria-label="Holding"
          value=""
          onChange={(e) => {
            if (e.target.value) set([...held, e.target.value]);
            setSlot("");
          }}
        >
          <option value="">Holding…</option>
          {lib.blocks
            .filter((b) => b.slot === slot && !b.hidden)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
      )}
    </div>
  );
}

/** A yes or no kept in the browser, so it holds from one list to the next. */
function useStoredFlag(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  return [
    on,
    (v) => {
      setOn(v);
      try {
        localStorage.setItem(key, v ? "1" : "0");
      } catch {
        // Private windows may refuse storage: the choice then lasts for this page only.
      }
    },
  ];
}

type TreeItem = EntrySummary & { parents: string[] };

/**
 * Every entry at once, nested under its parents: continents, then the regions inside, then
 * their subregions, down to the smallest place. Listing every type, each type is its own section.
 */
function NestedList({
  type,
  tag,
  at,
  held,
  linked,
}: {
  type: string | undefined;
  tag: string | undefined;
  at: number | undefined;
  held: string[];
  linked: boolean;
}) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { allDates, cursor } = useCursor();
  const { data, error } = useQuery({
    queryKey: ["entries", world, "tree", type, tag, at, held.join("|")],
    queryFn: () => api.entryTree(world, { type, tag, at, ...(held.length ? { block: held } : {}) }),
    placeholderData: (prev) => prev,
  });
  if (error) return <p className="error">{error.message}</p>;
  if (!data || !info) return <p>Loading…</p>;
  const ids = new Set(data.items.map((e) => e.id));
  // Under its first parent that is listed too; the rest start the tree.
  const children = new Map<string, TreeItem[]>();
  const roots: TreeItem[] = [];
  for (const e of data.items) {
    const p = e.parents.find((x) => x !== e.id && ids.has(x));
    if (p) children.set(p, [...(children.get(p) ?? []), e]);
    else roots.push(e);
  }
  const count = (
    <p className="muted" data-testid="list-count">
      {data.total} entries
      {allDates || !cursor.ok ? ", at any date" : ` that exist on ${cursor.label}`}
    </p>
  );
  const tree = (items: TreeItem[]) => (
    <ul className="entry-tree">
      {items.map((e) => (
        <TreeNode key={e.id} entry={e} kids={children} linked={linked} seen={new Set()} />
      ))}
    </ul>
  );
  if (type)
    return (
      <div data-testid="entry-tree" className="entry-list">
        {count}
        {tree(roots)}
      </div>
    );
  // All entries: one section per top type (Person, Place, Group...), each one closable.
  const top = (t: string) => rootType(info.types, t);
  const sections = typeTree(info.types)
    .filter((x) => x.depth === 0)
    .map(({ type: t }) => ({ t, items: roots.filter((e) => top(e.type) === t.id) }))
    .filter((x) => x.items.length);
  return (
    <div data-testid="entry-tree" className="entry-list">
      {count}
      {sections.map(({ t, items }) => (
        <details key={t.id} className="type-section" open>
          <summary>
            {t.name} <small className="muted">{data.items.filter((e) => top(e.type) === t.id).length}</small>
          </summary>
          {tree(items)}
        </details>
      ))}
    </div>
  );
}

function rootType(types: { id: string; parent?: string | null }[], id: string): string {
  let t = id;
  for (let p = types.find((x) => x.id === t)?.parent; p; p = types.find((x) => x.id === t)?.parent) t = p;
  return t;
}

function EntryLine({ entry, extra }: { entry: EntrySummary; extra?: ReactNode }) {
  const { to } = useCursor();
  const { data: info } = useWorld();
  return (
    <>
      <Link to={to(`/e/${entry.id}`)}>{entry.title}</Link>{" "}
      <small className="muted">{info?.types.find((t) => t.id === entry.type)?.name ?? entry.type}</small>
      {entry.status !== "canon" && <small className={`status ${entry.status}`}>{entry.status}</small>}
      {extra}
    </>
  );
}

function TreeNode({
  entry,
  kids,
  linked,
  seen,
}: {
  entry: TreeItem;
  kids: Map<string, TreeItem[]>;
  linked: boolean;
  seen: Set<string>;
}) {
  const below = seen.has(entry.id) ? [] : (kids.get(entry.id) ?? []);
  const inner = new Set(seen).add(entry.id);
  const more = linked && <LinkedEntries id={entry.id} />;
  if (!below.length)
    return (
      <li>
        <EntryLine entry={entry} />
        {more}
      </li>
    );
  return (
    <li>
      <details>
        <summary>
          <EntryLine entry={entry} extra={<small className="muted"> · {below.length} inside</small>} />
        </summary>
        {more}
        <ul className="entry-tree">
          {below.map((e) => (
            <TreeNode key={e.id} entry={e} kids={kids} linked={linked} seen={inner} />
          ))}
        </ul>
      </details>
    </li>
  );
}

/**
 * What an entry's page links to (its parts, members, rulers, gods, land...), sorted into People,
 * Places, Groups and the other types. Loaded when opened; each linked entry opens the same way.
 */
function LinkedEntries({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="linked" onToggle={(e) => setOpen(e.currentTarget.open)} data-testid={`linked-${id}`}>
      <summary className="muted">Linked entries</summary>
      {open && <LinkedGroups id={id} />}
    </details>
  );
}

function LinkedGroups({ id }: { id: string }) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { data, error } = useQuery({
    queryKey: ["linked", world, id],
    queryFn: () => api.linked(world, id),
  });
  if (error) return <p className="error">{error.message}</p>;
  if (!data || !info) return <p className="muted">Loading…</p>;
  if (!data.items.length) return <p className="muted">Nothing linked.</p>;
  const groups = typeTree(info.types)
    .filter((x) => x.depth === 0)
    .map(({ type: t }) => ({ t, items: data.items.filter((e) => rootType(info.types, e.type) === t.id) }))
    .filter((x) => x.items.length);
  return (
    <ul className="linked-groups">
      {groups.map(({ t, items }) => (
        <li key={t.id}>
          <details>
            <summary>
              {t.name} <small className="muted">{items.length}</small>
            </summary>
            <ul className="entry-tree">
              {items.map((e) => (
                <li key={e.id}>
                  <EntryLine entry={e} extra={<small className="muted"> · {e.via.join(", ")}</small>} />
                  <LinkedEntries id={e.id} />
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
