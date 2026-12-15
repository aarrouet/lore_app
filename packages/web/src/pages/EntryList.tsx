import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api.js";
import { useLibrary } from "../components/Blocks.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";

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
  // The list follows the date unless "All dates" is on.
  const { data, error } = useQuery({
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
      {error && <p className="error">{error.message}</p>}
      {data && (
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
