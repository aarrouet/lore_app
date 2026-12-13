/** Two cultures, faiths, polities or people side by side, slot by slot, at the date shown. */
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { api } from "../api.js";
import { useCursor, useWorldId } from "../hooks.js";

export function Compare() {
  const world = useWorldId();
  const [params] = useSearchParams();
  const { cursor, allDates, to } = useCursor();
  const a = params.get("a") ?? "";
  const b = params.get("b") ?? "";
  const t = !allDates && cursor.ok ? cursor.t : undefined;
  const { data, error } = useQuery({
    queryKey: ["compare", world, a, b, t],
    queryFn: () => api.compare(world, a, b, t),
    enabled: !!a && !!b,
  });
  if (!a || !b) return <p>Pick two entries to compare from an entry's page.</p>;
  if (error) return <p className="error">{error.message}</p>;
  if (!data) return <p>Loading…</p>;
  const differ = data.rows.filter((r) => !r.same).length;
  return (
    <article>
      <h1>
        <Link to={to(`/e/${data.a.id}`)}>{data.a.name}</Link> and{" "}
        <Link to={to(`/e/${data.b.id}`)}>{data.b.name}</Link>
      </h1>
      <p className="muted">
        {differ === 0 ? "The same in every slot." : `${differ} of ${data.rows.length} slots differ.`}{" "}
        {allDates ? "Every date." : cursor.ok ? `In ${cursor.label}.` : ""}
      </p>
      <table className="compare" aria-label="Comparison">
        <thead>
          <tr>
            <th>Slot</th>
            <th>{data.a.name}</th>
            <th>{data.b.name}</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.slot.id} className={r.same ? "same" : "differs"} data-testid={`compare-${r.slot.id}`}>
              <th scope="row">
                {r.slot.name} <small className="muted">{r.slot.group}</small>
              </th>
              <td>{r.a.map((x) => x.name).join(", ") || "—"}</td>
              <td>{r.b.map((x) => x.name).join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
