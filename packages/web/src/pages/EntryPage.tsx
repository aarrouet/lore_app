/** The wiki page of one entry, shown as it was at the time cursor. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { type EntryView, type Ref, api } from "../api.js";
import { Body } from "../body.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";

export function EntryPage() {
  const world = useWorldId();
  const id = useParams().id!;
  const { cursor, to } = useCursor();
  const t = cursor.ok ? cursor.t : null;
  const { data: view, error } = useQuery({
    queryKey: ["view", world, id, t],
    queryFn: () => api.view(world, id, t!),
    enabled: t !== null,
    placeholderData: (prev) => (prev?.entry.id === id ? prev : undefined),
  });

  if (error) return <p className="error">{error.message}</p>;
  if (!view) return <p>Loading…</p>;
  const { entry } = view;
  const link = (r: Ref) => (
    <Link key={r.id} to={to(`/e/${r.id}`)}>
      {r.name}
    </Link>
  );

  return (
    <article className="entry">
      {view.breadcrumb.length > 1 && (
        <nav className="breadcrumb" aria-label="Location">
          {view.breadcrumb.slice(0, -1).map((r, i) => (
            <span key={r.id}>
              {i > 0 && " › "}
              {link(r)}
            </span>
          ))}
        </nav>
      )}
      <header>
        <h1>{entry.name}</h1>
        <span className="actions">
          <Link to={to(`/e/${id}/edit`)} className="button">
            Edit
          </Link>
          <Link to={to(`/e/${id}/history`)}>History</Link>
        </span>
      </header>
      <p className="muted">
        {entry.typeName}
        {entry.name !== entry.title && <> · usually called {entry.title}</>}
        {entry.status !== "canon" && <span className={`status ${entry.status}`}>{entry.status}</span>}
      </p>
      {!view.existsAtT && cursor.ok && (
        <p className="notice" role="note">
          Does not exist in {cursor.label}
          {entry.time ? ` (${entry.time})` : ""}.
        </p>
      )}

      <div className="entry-grid">
        <div>
          {entry.summary && <p className="summary">{entry.summary}</p>}
          <Body body={entry.body} links={view.links} href={(lid) => to(`/e/${lid}`)} />
          <Sections view={view} link={link} />
        </div>
        <Infobox view={view} link={link} />
      </div>
    </article>
  );
}

function Infobox({ view, link }: { view: EntryView; link: (r: Ref) => React.ReactNode }) {
  const { entry } = view;
  return (
    <aside className="infobox" aria-label="Facts">
      <dl>
        {entry.time && (
          <>
            <dt>Time</dt>
            <dd>{entry.time}</dd>
          </>
        )}
        {view.location && (
          <>
            <dt>Where</dt>
            <dd>{link(view.location)}</dd>
          </>
        )}
        {view.parentEvent && (
          <>
            <dt>Part of</dt>
            <dd>{link(view.parentEvent)}</dd>
          </>
        )}
        {view.fields
          .filter((f) => f.current || f.history.length > 0)
          .map((f) => (
            <div key={f.key} data-testid={`field-${f.key}`}>
              <dt>{f.label}</dt>
              <dd>
                {f.current ? (
                  f.current.ref ? (
                    link(f.current.ref)
                  ) : (
                    f.current.text
                  )
                ) : (
                  <span className="muted">—</span>
                )}
                {f.history.length > 1 && (
                  <details>
                    <summary>History</summary>
                    <ul>
                      {f.history.map((h, i) => (
                        <li key={i} className={h.current ? "current" : ""}>
                          {h.ref ? link({ ...h.ref, name: h.text }) : h.text}
                          {h.time && <small className="muted"> {h.time}</small>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </dd>
            </div>
          ))}
        {entry.aliases.length > 0 && (
          <>
            <dt>Also called</dt>
            {entry.aliases.map((a) => (
              <dd key={a.name}>
                {a.name} {a.time && <small className="muted">{a.time}</small>}
              </dd>
            ))}
          </>
        )}
        {entry.tags.length > 0 && (
          <>
            <dt>Tags</dt>
            <dd>{entry.tags.join(", ")}</dd>
          </>
        )}
        <dt>Importance</dt>
        <dd>{"★".repeat(entry.importance)}</dd>
      </dl>
    </aside>
  );
}

function Sections({ view, link }: { view: EntryView; link: (r: Ref) => React.ReactNode }) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const remove = useMutation({
    mutationFn: (rid: string) => api.deleteRelation(world, rid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["view", world] }),
  });
  const groups = new Map<string, EntryView["relations"]>();
  for (const r of view.relations) groups.set(r.label, [...(groups.get(r.label) ?? []), r]);
  const dated = (items: (Ref & { date: string | null })[]) => (
    <ul>
      {items.map((e) => (
        <li key={e.id}>
          {link(e)} {e.date && <small className="muted">{e.date}</small>}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <section aria-label="Relations">
        <h2>Relations</h2>
        {groups.size === 0 && <p className="muted">None at this date.</p>}
        <dl className="relations">
          {[...groups].map(([label, rels]) => (
            <div key={label}>
              <dt>{label}</dt>
              {rels.map((r) => (
                <dd key={r.id}>
                  {link(r.other)}
                  {r.role && <> ({r.role})</>}
                  {r.time && <small className="muted"> {r.time}</small>}
                  {r.note && <div className="muted">{r.note}</div>}
                  <button
                    className="link"
                    aria-label={`Remove ${label} ${r.other.name}`}
                    onClick={() => remove.mutate(r.id)}
                  >
                    ×
                  </button>
                </dd>
              ))}
            </div>
          ))}
        </dl>
        {adding && info ? (
          <AddRelation entryId={view.entry.id} kinds={info.relationKinds} onDone={() => setAdding(false)} />
        ) : (
          <button onClick={() => setAdding(true)}>Add a relation</button>
        )}
      </section>
      {view.children.length > 0 && (
        <section>
          <h2>Places inside</h2>
          <ul className="inline">
            {view.children.map((c) => (
              <li key={c.id}>{link(c)}</li>
            ))}
          </ul>
        </section>
      )}
      {view.subEvents.length > 0 && (
        <section>
          <h2>Parts of this event</h2>
          {dated(view.subEvents)}
        </section>
      )}
      {view.events.length > 0 && (
        <section>
          <h2>Events here</h2>
          {dated(view.events)}
        </section>
      )}
      {view.backlinks.length > 0 && (
        <section>
          <h2>Mentioned in</h2>
          <ul className="inline">
            {view.backlinks.map((b) => (
              <li key={b.id}>{link(b)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function AddRelation({
  entryId,
  kinds,
  onDone,
}: {
  entryId: string;
  kinds: { id: string; forward: string; reverse: string; symmetric: boolean }[];
  onDone: () => void;
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  // "ruler_of:out" means this entry is the ruler; "ruler_of:in" means it is ruled by the other.
  const [kind, setKind] = useState(`${kinds[0]?.id}:out`);
  const [other, setOther] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [role, setRole] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const options = kinds.flatMap((k) =>
    k.symmetric
      ? [{ value: `${k.id}:out`, label: k.forward }]
      : [
          { value: `${k.id}:out`, label: k.forward },
          { value: `${k.id}:in`, label: k.reverse },
        ],
  );

  return (
    <form
      className="card add-relation"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!other) return setErr("Pick the other entry");
        const [k, dir] = kind.split(":") as [string, string];
        try {
          await api.addRelation(world, {
            kind: k,
            from: dir === "out" ? entryId : other,
            to: dir === "out" ? other : entryId,
            ...(time.trim() ? { time } : {}),
            ...(role.trim() ? { role } : {}),
          });
          await qc.invalidateQueries({ queryKey: ["view", world] });
          onDone();
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <label>
        This entry is{" "}
        <select aria-label="Relation" value={kind} onChange={(e) => setKind(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <EntryPicker world={world} label="Other entry" value={other} onPick={(h) => setOther(h?.id ?? null)} />
      <label>
        When{" "}
        <input
          aria-label="Relation time"
          placeholder="e.g. 1519..1556"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      <label>
        Role <input aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} />
      </label>
      <button type="submit">Add</button>
      <button type="button" onClick={onDone}>
        Cancel
      </button>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
