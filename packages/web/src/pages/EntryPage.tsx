/** The wiki page of one entry, shown as it was at the time cursor. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { type EntryView, type Ref, type RelationView, api } from "../api.js";
import { Body } from "../body.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { TransitionSentence, TransitionsSection } from "../components/Transitions.js";
import { PersonSections } from "../components/people/PersonSections.js";
import { TerritorySections } from "../components/Territory.js";
import { PolitySections } from "../components/Polity.js";
import { BlocksSection } from "../components/Blocks.js";
import { ResearchTags } from "../components/ResearchTags.js";
import { EventSections } from "../components/EventSections.js";
import { IMPORTANCE_LEVELS, PERSON_RELATION_KINDS, importanceName } from "@lore/core";
import { useCursor, useWorld, useWorldId } from "../hooks.js";

export function EntryPage() {
  const world = useWorldId();
  const id = useParams().id!;
  const { cursor, to, allDates } = useCursor();
  const t = cursor.ok ? cursor.t : null;
  // For people: derive relatives from the truth or from what the world believes, and how far.
  const [family, setFamily] = useState<"truth" | "public">("truth");
  const [depth, setDepth] = useState(3);
  const { data: view, error } = useQuery({
    queryKey: ["view", world, id, t, family, depth],
    queryFn: () => api.view(world, id, t!, { family, depth }),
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
        <ProfileLine view={view} />
        {entry.name !== entry.title && <> · usually called {entry.title}</>}
        {entry.status !== "canon" && <span className={`status ${entry.status}`}>{entry.status}</span>}
      </p>
      {!view.existsAtT && cursor.ok && !allDates && (
        <p className="notice" role="note">
          Does not exist in {cursor.label}
          {entry.time ? ` (${entry.time})` : ""}.
        </p>
      )}

      <div className="entry-grid">
        <div>
          {entry.summary && <p className="summary">{entry.summary}</p>}
          <Body body={entry.body} links={view.links} href={(lid) => to(`/e/${lid}`)} />
          {view.person && (
            <PersonSections
              personId={entry.id}
              person={view.person}
              link={link}
              family={family}
              setFamily={setFamily}
              depth={depth}
              setDepth={setDepth}
            />
          )}
          <BlocksSection view={view} />
          <PolitySections view={view} link={link} />
          <TerritorySections view={view} link={link} />
          <Sections view={view} link={link} />
          <ResearchTags entryId={entry.id} />
        </div>
        <Infobox view={view} link={link} />
      </div>
    </article>
  );
}

/**
 * A person's nature and callings, or a place's form and functions, at the date:
 * "Undead · Clergy, Ruler", "Settlement · Port, Market and trade". Defaults go unsaid.
 */
function ProfileLine({ view }: { view: EntryView }) {
  const slots = view.blocks?.groups.flatMap((g) => g.slots) ?? [];
  const now = (id: string) =>
    slots
      .find((s) => s.slot.id === id)
      ?.picks.filter((p) => p.current)
      .map((p) => p.block.name) ?? [];
  const nature = now("nature")[0] ?? now("form")[0] ?? now("group-kind")[0];
  const callings = [...now("calling"), ...now("function"), ...now("group-purpose")];
  if (!nature && !callings.length) return null;
  return (
    <span data-testid="profile-line">
      {nature && <> · {nature}</>}
      {callings.length > 0 && <> · {callings.join(", ")}</>}
    </span>
  );
}

function Infobox({ view, link }: { view: EntryView; link: (r: Ref) => React.ReactNode }) {
  const { entry } = view;
  return (
    <aside className="infobox" aria-label="Facts">
      <dl>
        {entry.time && (
          <>
            <dt>{view.person ? "Life" : "Time"}</dt>
            <dd>{entry.time}</dd>
          </>
        )}
        {view.person && (view.person.age !== null || view.person.ageAtDeath !== null) && (
          <>
            <dt>Age</dt>
            <dd data-testid="age">
              {view.person.age !== null ? view.person.age : `died aged ${view.person.ageAtDeath}`}
            </dd>
          </>
        )}
        {view.person && view.person.status.length > 0 && (
          <>
            <dt>Status</dt>
            <dd>{view.person.status.join(", ")}</dd>
          </>
        )}
        {view.person?.birthOrder && (
          <>
            <dt>Birth order</dt>
            <dd>{view.person.birthOrder}</dd>
          </>
        )}
        {view.origin && (
          <>
            <dt>Began</dt>
            <dd data-testid="origin">
              <TransitionSentence tr={view.origin} self={entry.id} link={link} />
            </dd>
          </>
        )}
        {view.fate && (
          <>
            <dt>Ended</dt>
            <dd data-testid="fate">
              <TransitionSentence tr={view.fate} self={entry.id} link={link} />
            </dd>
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
              <dt title={f.section ? `Part of ${f.section}` : undefined}>{f.label}</dt>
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
        <dd title={IMPORTANCE_LEVELS.find((l) => l.value === entry.importance)?.meaning}>
          {importanceName(entry.importance)}
        </dd>
      </dl>
    </aside>
  );
}

function Sections({ view, link }: { view: EntryView; link: (r: Ref) => React.ReactNode }) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { cursor, allDates } = useCursor();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (rid: string) => api.deleteRelation(world, rid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["view", world] }),
  });
  const dated = (items: (Ref & { date: string | null })[]) => (
    <ul>
      {items.map((e) => (
        <li key={e.id}>
          {link(e)} {e.date && <small className="muted">{e.date}</small>}
        </li>
      ))}
    </ul>
  );
  const family = info?.types.find((ty) => ty.id === view.entry.type)?.family;
  const dateLabel = cursor.ok ? cursor.label : "this date";

  return (
    <>
      <section aria-label="Relations">
        <h2>{view.person ? "Other relations" : "Relations"}</h2>
        {allDates ? (
          <>
            <p className="muted">Every relation, at any date.</p>
            <div data-testid="current-relations">
              <RelationList relations={view.allRelations} link={link} onRemove={(id) => remove.mutate(id)} />
            </div>
          </>
        ) : (
          <>
            {view.relations.length === 0 && (
              <p className="muted">
                {view.existsAtT
                  ? `None on ${dateLabel}.`
                  : `None on ${dateLabel}: this entry does not exist then.`}
              </p>
            )}
            <div data-testid="current-relations">
              <RelationList relations={view.relations} link={link} onRemove={(id) => remove.mutate(id)} />
            </div>
            {view.allRelations.length > view.relations.length && (
              <details className="all-relations">
                <summary>All relations, at any date ({view.allRelations.length})</summary>
                <RelationList
                  relations={view.allRelations}
                  link={link}
                  onRemove={(id) => remove.mutate(id)}
                />
              </details>
            )}
          </>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {adding && info ? (
          <AddRelation
            entryId={view.entry.id}
            kinds={info.relationKinds.filter(
              (k) =>
                // People's family and friendships have their own sections.
                !(view.person && (PERSON_RELATION_KINDS as readonly string[]).includes(k.id)),
            )}
            onDone={(message) => {
              setAdding(false);
              setNotice(message);
            }}
          />
        ) : (
          <button
            onClick={() => {
              setAdding(true);
              setNotice(null);
            }}
          >
            Add a relation
          </button>
        )}
      </section>
      <TransitionsSection
        view={view}
        link={link}
        canAdd={family === "place" || family === "polity" || family === "group"}
      />
      {view.event && <EventSections entryId={view.entry.id} event={view.event} link={link} />}
      {view.participation.length > 0 && (
        <section aria-label="Took part in">
          <h2>{view.person ? "Life events" : "Took part in"}</h2>
          <ul className="timeline">
            {view.participation.map((p) => (
              <li key={p.id} className={p.current ? "current" : ""}>
                {p.time && <small className="muted">{p.time} </small>}
                {link(p.event)}
                {(p.role || p.part !== "participant") && <> ({p.role ?? p.part})</>}
                {p.side && <small className="muted"> with {p.side}</small>}
                {p.outcome && <small className="muted"> · {p.outcome}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.children.length > 0 && (
        <section aria-label={view.isFaith ? "Branches and faiths" : "Places inside"}>
          <h2>{view.isFaith ? "Branches and faiths" : "Places inside"}</h2>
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

function RelationList({
  relations,
  link,
  onRemove,
}: {
  relations: RelationView[];
  link: (r: Ref) => React.ReactNode;
  onRemove: (id: string) => void;
}) {
  const groups = new Map<string, RelationView[]>();
  for (const r of relations) groups.set(r.label, [...(groups.get(r.label) ?? []), r]);
  return (
    <dl className="relations">
      {[...groups].map(([label, rels]) => (
        <div key={label}>
          <dt>{label}</dt>
          {rels.map((r) => (
            <dd key={r.id} className={r.current ? "" : "not-current"}>
              <span
                className={r.otherExists ? "" : "gone"}
                title={r.otherExists ? undefined : "Does not exist at this date"}
              >
                {link(r.other)}
              </span>
              {r.role && <> ({r.role})</>}
              {r.time && <small className="muted"> {r.time}</small>}
              {r.note && <div className="muted">{r.note}</div>}
              <button
                className="link"
                aria-label={`Remove ${label} ${r.other.name}`}
                onClick={() => onRemove(r.id)}
              >
                ×
              </button>
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function AddRelation({
  entryId,
  kinds,
  onDone,
}: {
  entryId: string;
  kinds: { id: string; forward: string; reverse: string; symmetric: boolean }[];
  onDone: (message: string | null) => void;
}) {
  const world = useWorldId();
  const { cursor } = useCursor();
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
        if (!other) return setErr("Pick the other entry from the list that appears as you type.");
        const [k, dir] = kind.split(":") as [string, string];
        try {
          const { id } = await api.addRelation(world, {
            kind: k,
            from: dir === "out" ? entryId : other,
            to: dir === "out" ? other : entryId,
            ...(time.trim() ? { time } : {}),
            ...(role.trim() ? { role } : {}),
          });
          if (!cursor.ok) return onDone(null);
          // Tell the user when the new relation is hidden at the current date.
          const view = await qc.fetchQuery({
            queryKey: ["view", world, entryId, cursor.t],
            queryFn: () => api.view(world, entryId, cursor.t),
            staleTime: 0,
          });
          await qc.invalidateQueries({ queryKey: ["view", world] });
          const added = view.allRelations.find((r) => r.id === id);
          onDone(
            added && !added.current
              ? `Added. It does not show on ${cursor.label} because it holds ${added.time ?? "at other dates"}` +
                  " (a relation only holds while both entries exist). It is listed under “All relations”."
              : null,
          );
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
      <button type="button" onClick={() => onDone(null)}>
        Cancel
      </button>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
