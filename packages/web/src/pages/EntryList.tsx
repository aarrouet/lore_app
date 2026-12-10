import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";

const PAGE = 50;

export function EntryList() {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { to, cursor } = useCursor();
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? undefined;
  const tag = params.get("tag") ?? undefined;
  const page = Number(params.get("page") ?? 0);
  // By default the list follows the date box; "all=1" shows every entry whatever its dates.
  const showAll = params.get("all") === "1" || !cursor.ok;
  const at = showAll || !cursor.ok ? undefined : cursor.t;
  const { data, error } = useQuery({
    queryKey: ["entries", world, type, tag, page, at],
    queryFn: () => api.entries(world, { type, tag, at, limit: PAGE, offset: page * PAGE }),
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
      <h1>{type ? typeName(type) : tag ? `Tagged “${tag}”` : "All entries"}</h1>
      {error && <p className="error">{error.message}</p>}
      {data && (
        <>
          <p className="muted">
            {data.total} entries{" "}
            <label>
              <input
                type="checkbox"
                checked={!showAll}
                disabled={!cursor.ok}
                onChange={(e) => {
                  const next = new URLSearchParams(params);
                  if (e.target.checked) next.delete("all");
                  else next.set("all", "1");
                  next.delete("page");
                  setParams(next);
                }}
              />{" "}
              only those that exist on {cursor.ok ? cursor.label : "the chosen date"}
            </label>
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
