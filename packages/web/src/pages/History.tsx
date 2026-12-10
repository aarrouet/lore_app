/** Every saved version of an entry, with a way back to any of them. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api.js";
import { useCursor, useWorldId } from "../hooks.js";

export function History() {
  const world = useWorldId();
  const id = useParams().id!;
  const { to } = useCursor();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { data: revisions } = useQuery({
    queryKey: ["revisions", world, id],
    queryFn: () => api.revisions(world, id),
  });
  const { data: state } = useQuery({
    queryKey: ["revision", world, id, selected],
    queryFn: () => api.revision(world, id, selected!),
    enabled: selected !== null,
  });
  const latest = revisions?.[0]?.id;
  // Versions are numbered per entry, oldest first; the server ids are shared by the whole world.
  const number = (rev: number) =>
    revisions ? revisions.length - revisions.findIndex((r) => r.id === rev) : 0;

  const restore = async (rev: number) => {
    const n = number(rev);
    await api.restore(world, id, rev);
    await qc.invalidateQueries({ queryKey: ["revisions", world, id] });
    await qc.invalidateQueries({ queryKey: ["view", world] });
    await qc.invalidateQueries({ queryKey: ["entry", world, id] });
    setMessage(`Restored version ${n} as a new version.`);
    setSelected(null);
  };

  return (
    <>
      <h1>
        History of <Link to={to(`/e/${id}`)}>{id}</Link>
      </h1>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <div className="history">
        <ol reversed>
          {revisions?.map((r) => (
            <li key={r.id}>
              <button className="link" onClick={() => setSelected(r.id)} aria-pressed={selected === r.id}>
                Version {number(r.id)}
              </button>{" "}
              <small className="muted">{new Date(r.at).toLocaleString("en")}</small>
              {r.id === latest && <small> (current)</small>}
            </li>
          ))}
        </ol>
        {state && selected !== null && (
          <section className="card">
            <h2>Version {number(selected)}</h2>
            <dl>
              <dt>Title</dt>
              <dd>{state.title}</dd>
              <dt>Summary</dt>
              <dd>{state.summary || "—"}</dd>
              <dt>Time</dt>
              <dd>{state.time || "—"}</dd>
              <dt>Tags</dt>
              <dd>{state.tags.join(", ") || "—"}</dd>
              <dt>Facts</dt>
              <dd>
                {state.fields.length === 0
                  ? "—"
                  : state.fields
                      .map(
                        (f) =>
                          `${f.field}: ${typeof f.value === "object" ? f.value.entry : f.value}${f.time ? ` (${f.time})` : ""}`,
                      )
                      .join("; ")}
              </dd>
            </dl>
            {selected !== latest && (
              <button onClick={() => void restore(selected)}>Restore this version</button>
            )}
          </section>
        )}
      </div>
    </>
  );
}
