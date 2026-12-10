import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api.js";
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
  // The list follows the date unless "All dates" is on.
  const { data, error } = useQuery({
    queryKey: ["entries", world, type, tag, page, at, missing],
    queryFn: async () => {
      if (!missing) return api.entries(world, { type, tag, at, limit: PAGE, offset: page * PAGE });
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
