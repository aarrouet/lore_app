/**
 * The people part of a person's page: warnings, family (parents, children, siblings, other
 * relatives), partners, relationships with other people, roles and suggestions.
 */
import { Fragment, useState } from "react";
import { Link } from "react-router";
import {
  type BondView,
  type PersonRef,
  type PersonView,
  type Ref,
  type RelativeView,
  api,
} from "../../api.js";
import { useCursor, useWorldId } from "../../hooks.js";
import { EntryPicker } from "../EntryPicker.js";
import {
  BondEditor,
  ParentageForm,
  PartnershipForm,
  RelativeCreator,
  RoleForm,
  useRefresh,
} from "./forms.js";

type LinkFn = (r: Ref) => React.ReactNode;

/** Which form is open: one at a time on a page. */
type Open =
  | { what: "parent" | "child" | "partner" | "role" | "bond" | "sibling-link" }
  | { what: "edit-parentage"; id: string; side: "parent" | "child" }
  | { what: "edit-partner"; id: string }
  | { what: "edit-role"; id: string }
  | { what: "edit-bond"; id: string }
  | { what: "pin"; other: PersonRef }
  | { what: "new-relative"; relation: "parent" | "child" | "sibling" }
  | { what: "name-unnamed"; id: string; label: string }
  | null;

function Person({ r, link }: { r: PersonRef; link: LinkFn }) {
  if (r.type === "unnamed") return <em>{r.name}</em>;
  return (
    <span className={r.alive ? "" : "gone"} title={r.alive ? undefined : "Not alive at this date"}>
      {link(r)}
    </span>
  );
}

function Badge({ children, kind = "" }: { children: React.ReactNode; kind?: string }) {
  return <span className={`badge ${kind}`}>{children}</span>;
}

/** The people a relative is found through: a path ("A → B"), or shared parents ("A and B"). */
function Via({ via, link, sep = " → " }: { via: PersonRef[]; link: LinkFn; sep?: string }) {
  if (!via.length) return null;
  return (
    <small className="muted">
      {" "}
      through{" "}
      {via.map((v, i) => (
        <Fragment key={v.id}>
          {i > 0 && sep}
          <Person r={v} link={link} />
        </Fragment>
      ))}
    </small>
  );
}

export function PersonSections({
  personId,
  person,
  link,
  family,
  setFamily,
  depth,
  setDepth,
}: {
  personId: string;
  person: PersonView;
  link: LinkFn;
  family: "truth" | "public";
  setFamily: (v: "truth" | "public") => void;
  depth: number;
  setDepth: (d: number) => void;
}) {
  const world = useWorldId();
  const refresh = useRefresh();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const act = async (fn: () => Promise<unknown>) => {
    await fn();
    await refresh();
  };
  const is = (what: string) => open?.what === what;
  const myParentLinks = person.parents.map((p) => ({ id: p.id, label: `${p.word} ${p.parent.name}` }));

  const relativeRow = (r: RelativeView) => (
    <li key={`${r.other.id}-${r.word}`} className={r.state === "former" ? "not-current" : ""}>
      <span className="word">{r.word}</span> <Person r={r.other} link={link} />
      <Via
        via={r.via}
        link={link}
        sep={r.group === "sibling" && r.siblingKind !== "step" ? " and " : " → "}
      />
      {r.pinned && <Badge>pinned</Badge>}{" "}
      {!r.pinned && (
        <button className="link" onClick={() => setOpen({ what: "pin", other: r.other })}>
          pin
        </button>
      )}{" "}
      <button
        className="link"
        aria-label={`Hide ${r.other.name}`}
        onClick={() => void act(() => api.setHidden(world, personId, r.other.id, true))}
      >
        hide
      </button>
    </li>
  );

  return (
    <>
      {person.warnings.length > 0 && (
        <section aria-label="Warnings" className="warnings">
          {person.warnings.map((w) => (
            <p className="notice" role="note" key={w.key}>
              {w.message}{" "}
              <button
                className="link"
                onClick={() => void act(() => api.dismissWarning(world, personId, w.key))}
              >
                Dismiss
              </button>
            </p>
          ))}
        </section>
      )}

      <section aria-label="Family" className="family">
        <h2>Family</h2>
        <label className="family-view">
          Show{" "}
          <select
            aria-label="Family view"
            value={family}
            onChange={(e) => setFamily(e.target.value as "truth" | "public")}
          >
            <option value="truth">the truth</option>
            <option value="public">what the world believes</option>
          </select>
        </label>

        <h3>Parents</h3>
        {person.parents.length === 0 && <p className="muted">No parents yet.</p>}
        <ul className="people-list" data-testid="parents">
          {person.parents.map((p) => (
            <li key={p.id} className={p.counted ? "" : "not-current"}>
              <span className="word">{p.word}</span> <Person r={p.parent} link={link} />
              {p.legitimacy && p.legitimacy !== "legitimate" && <Badge kind="legit">{p.legitimacy}</Badge>}
              {p.knowledge !== "known" && <Badge kind={p.knowledge}>{p.knowledge}</Badge>}
              {p.separation && (
                <Badge>
                  {p.separation.kind}
                  {p.separation.date && ` in ${p.separation.date}`}
                </Badge>
              )}
              {p.time && <small className="muted"> {p.time}</small>}
              {p.override && (p.override.mine || p.override.theirs) && (
                <small className="muted">
                  {" "}
                  (attitude here: {p.override.mine ?? "—"} / {p.override.theirs ?? "—"})
                </small>
              )}
              {p.note && <div className="muted">{p.note}</div>}{" "}
              <button
                className="link"
                onClick={() => setOpen({ what: "edit-parentage", id: p.id, side: "parent" })}
              >
                edit
              </button>{" "}
              {p.parent.type === "unnamed" && (
                <button
                  className="link"
                  onClick={() =>
                    setOpen({
                      what: "name-unnamed",
                      id: p.parent.id.replace("unnamed:", ""),
                      label: p.parent.name,
                    })
                  }
                >
                  say who
                </button>
              )}{" "}
              <button
                className="link"
                aria-label={`Remove parent ${p.parent.name}`}
                onClick={() => void act(() => api.deleteParentage(world, p.id))}
              >
                ×
              </button>
              {open?.what === "edit-parentage" && open.id === p.id && (
                <ParentageForm personId={personId} side="parent" id={p.id} initial={p.edit} onDone={close} />
              )}
              {open?.what === "name-unnamed" && p.parent.id === `unnamed:${open.id}` && (
                <NameUnnamed id={open.id} label={open.label} onDone={close} />
              )}
            </li>
          ))}
        </ul>
        {is("parent") ? (
          <ParentageForm personId={personId} side="parent" onDone={close} />
        ) : open?.what === "new-relative" && open.relation === "parent" ? (
          <RelativeCreator
            personId={personId}
            relation="parent"
            birthYear={person.birthYear}
            parentLinks={[]}
            onDone={close}
          />
        ) : (
          <div className="row">
            <button onClick={() => setOpen({ what: "parent" })}>Add a parent</button>
            <button onClick={() => setOpen({ what: "new-relative", relation: "parent" })}>
              Create a new parent
            </button>
          </div>
        )}

        <h3>Children</h3>
        {person.children.length === 0 && <p className="muted">No children yet.</p>}
        <div data-testid="children">
          {person.children.map((g, i) => (
            <div key={g.otherParent?.id ?? i}>
              {person.children.length > 1 || g.otherParent ? (
                <p className="muted">
                  With {g.otherParent ? <Person r={g.otherParent} link={link} /> : "no other parent known"}:
                </p>
              ) : null}
              <ul className="people-list">
                {g.children.map((c) => (
                  <li key={c.id} className={c.counted ? "" : "not-current"}>
                    <span className="word">{c.word}</span> <Person r={c.child} link={link} />
                    {c.illegitimate && <Badge kind="legit">illegitimate</Badge>}
                    {c.knowledge !== "known" && <Badge kind={c.knowledge}>{c.knowledge}</Badge>}
                    {c.separation && <Badge>{c.separation.kind}</Badge>}
                    {c.time && <small className="muted"> {c.time}</small>}{" "}
                    <button
                      className="link"
                      onClick={() => setOpen({ what: "edit-parentage", id: c.id, side: "child" })}
                    >
                      edit
                    </button>{" "}
                    <button
                      className="link"
                      aria-label={`Remove child ${c.child.name}`}
                      onClick={() => void act(() => api.deleteParentage(world, c.id))}
                    >
                      ×
                    </button>
                    {open?.what === "edit-parentage" && open.id === c.id && (
                      <ParentageForm
                        personId={personId}
                        side="child"
                        id={c.id}
                        initial={c.edit}
                        onDone={close}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {is("child") ? (
          <ParentageForm personId={personId} side="child" onDone={close} />
        ) : open?.what === "new-relative" && open.relation === "child" ? (
          <RelativeCreator
            personId={personId}
            relation="child"
            birthYear={person.birthYear}
            parentLinks={[]}
            onDone={close}
          />
        ) : (
          <div className="row">
            <button onClick={() => setOpen({ what: "child" })}>Add a child</button>
            <button onClick={() => setOpen({ what: "new-relative", relation: "child" })}>
              Create a new child
            </button>
          </div>
        )}

        <h3>Siblings</h3>
        {person.siblings.length === 0 && (
          <p className="muted">No siblings: they appear when two people share a parent.</p>
        )}
        <ul className="people-list" data-testid="siblings">
          {person.siblings.map(relativeRow)}
        </ul>
        {is("sibling-link") ? (
          <SiblingLink personId={personId} onDone={close} />
        ) : open?.what === "new-relative" && open.relation === "sibling" ? (
          <RelativeCreator
            personId={personId}
            relation="sibling"
            birthYear={person.birthYear}
            parentLinks={myParentLinks}
            onDone={close}
          />
        ) : (
          <div className="row">
            <button onClick={() => setOpen({ what: "sibling-link" })}>Add a sibling, parents unknown</button>
            <button onClick={() => setOpen({ what: "new-relative", relation: "sibling" })}>
              Create a new sibling
            </button>
          </div>
        )}

        <h3>Other family</h3>
        {person.kin.length + person.inLaws.length + person.steps.length === 0 && (
          <p className="muted">None found within {depth} generations.</p>
        )}
        <ul className="people-list" data-testid="other-family">
          {[...person.kin, ...person.steps, ...person.inLaws].map(relativeRow)}
        </ul>
        <div className="row">
          <button onClick={() => setDepth(depth > 3 ? 3 : 6)}>
            {depth > 3 ? "Show close family only" : "Show more distant relatives"}
          </button>
        </div>
        {person.hidden.length > 0 && (
          <details>
            <summary>Hidden from this page ({person.hidden.length})</summary>
            <ul className="people-list">
              {person.hidden.map((h) => (
                <li key={h.id}>
                  <Person r={h} link={link} />{" "}
                  <button
                    className="link"
                    onClick={() => void act(() => api.setHidden(world, personId, h.id, false))}
                  >
                    show again
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {open?.what === "pin" && (
          <BondEditor
            personId={personId}
            otherName={open.other.name}
            initial={{ a: personId, b: open.other.id, phases: [], cohabitations: [] }}
            onDone={close}
          />
        )}
      </section>

      <section aria-label="Partners">
        <h2>Partners</h2>
        {person.partners.length === 0 && <p className="muted">No partners yet.</p>}
        <ol className="people-list" data-testid="partners">
          {person.partners.map((p) => (
            <li key={p.id} className={p.state === "current" ? "" : "not-current"}>
              <span className="word">{p.word}</span> <Person r={p.other} link={link} />
              {p.forms.length > 1 && (
                <small className="muted">
                  {" "}
                  ({p.forms.map((f) => (f.date ? `${f.value} from ${f.date}` : f.value)).join(", ")})
                </small>
              )}
              {p.time && <small className="muted"> {p.time}</small>}
              {p.claimedBy && <Badge kind="claimed">claimed by {p.claimedBy.name}</Badge>}
              {p.annulled && <Badge>annulled: declared never valid</Badge>}
              {p.endReason && !p.annulled && p.state === "former" && <Badge>ended by {p.endReason}</Badge>}
              {p.arrangement && <Badge>{p.arrangement}</Badge>}
              {p.knowledge !== "known" && <Badge kind={p.knowledge}>{p.knowledge}</Badge>}
              {p.event && <small className="muted"> at {link(p.event)}</small>}
              {p.note && <div className="muted">{p.note}</div>}{" "}
              <button className="link" onClick={() => setOpen({ what: "edit-partner", id: p.id })}>
                edit
              </button>{" "}
              <button
                className="link"
                aria-label={`Remove partner ${p.other.name}`}
                onClick={() => void act(() => api.deletePartnership(world, p.id))}
              >
                ×
              </button>
              {open?.what === "edit-partner" && open.id === p.id && (
                <PartnershipForm personId={personId} id={p.id} initial={p.edit} onDone={close} />
              )}
            </li>
          ))}
        </ol>
        {is("partner") ? (
          <PartnershipForm personId={personId} onDone={close} />
        ) : (
          <button onClick={() => setOpen({ what: "partner" })}>Add a partner</button>
        )}
      </section>

      <section aria-label="Relationships">
        <h2>Relationships</h2>
        {person.bonds.length === 0 && <p className="muted">No relationships with other people yet.</p>}
        <ul className="bonds" data-testid="bonds">
          {person.bonds.map((b) => (
            <BondRow
              key={b.id}
              b={b}
              link={link}
              editing={open?.what === "edit-bond" && open.id === b.id}
              onEdit={() => setOpen({ what: "edit-bond", id: b.id })}
              onDelete={() => void act(() => api.deleteBond(world, b.id))}
              editor={
                <BondEditor personId={personId} otherName={b.other.name} initial={b.edit} onDone={close} />
              }
            />
          ))}
        </ul>
        {is("bond") ? (
          <BondEditor personId={personId} onDone={close} />
        ) : (
          <button onClick={() => setOpen({ what: "bond" })}>Add a relationship</button>
        )}
      </section>

      <section aria-label="Roles">
        <h2>Roles</h2>
        {person.roles.length === 0 && (
          <p className="muted">No roles yet (doctor, teacher, priest, colleague...).</p>
        )}
        <ul className="people-list" data-testid="roles">
          {person.roles.map((r) => (
            <li key={r.id} className={r.current ? "" : "not-current"}>
              <span className="word">{r.label}</span> <Person r={r.other} link={link} />
              {r.time && <small className="muted"> {r.time}</small>}
              {r.note && <div className="muted">{r.note}</div>}{" "}
              <button className="link" onClick={() => setOpen({ what: "edit-role", id: r.id })}>
                edit
              </button>{" "}
              <button
                className="link"
                aria-label={`Remove role ${r.label} ${r.other.name}`}
                onClick={() => void act(() => api.deleteRole(world, r.id))}
              >
                ×
              </button>
              {open?.what === "edit-role" && open.id === r.id && (
                <RoleForm personId={personId} id={r.id} initial={r.edit} onDone={close} />
              )}
            </li>
          ))}
        </ul>
        {is("role") ? (
          <RoleForm personId={personId} onDone={close} />
        ) : (
          <button onClick={() => setOpen({ what: "role" })}>Add a role</button>
        )}
      </section>

      {(person.suggestions.length > 0 || person.neighbours.length > 0) && (
        <section aria-label="Suggestions">
          <h2>From their homes</h2>
          {person.neighbours.length > 0 && (
            <p>
              Neighbours:{" "}
              {person.neighbours.map((n, i) => (
                <Fragment key={n.id}>
                  {i > 0 && ", "}
                  <Person r={n} link={link} />
                </Fragment>
              ))}
            </p>
          )}
          <ul className="people-list" data-testid="suggestions">
            {person.suggestions.map((s) => (
              <li key={`${s.kind}-${s.other.id}`}>
                {s.kind === "cohabitation" ? (
                  <>
                    May live with <Person r={s.other} link={link} /> in {link(s.place)}
                  </>
                ) : (
                  <>
                    Neighbour of <Person r={s.other} link={link} /> ({link(s.place)} and{" "}
                    {s.otherPlace && link(s.otherPlace)})
                  </>
                )}{" "}
                <button
                  onClick={() =>
                    void act(() =>
                      api.chooseSuggestion(world, personId, {
                        other: s.other.id,
                        kind: s.kind,
                        choice: "accepted",
                        ...(s.kind === "cohabitation" ? { place: s.place.id } : {}),
                      }),
                    )
                  }
                >
                  Accept
                </button>{" "}
                <button
                  onClick={() =>
                    void act(() =>
                      api.chooseSuggestion(world, personId, {
                        other: s.other.id,
                        kind: s.kind,
                        choice: "rejected",
                      }),
                    )
                  }
                >
                  Reject
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function BondRow({
  b,
  link,
  editing,
  onEdit,
  onDelete,
  editor,
}: {
  b: BondView;
  link: LinkFn;
  editing: boolean;
  onEdit: () => void;
  onDelete: () => void;
  editor: React.ReactNode;
}) {
  const feelings = (labels: string[]) => (labels.length ? labels.join(", ") : null);
  return (
    <li className="bond card">
      <div>
        <strong>
          <Person r={b.other} link={link} />
        </strong>
        {b.kinship && <span className="muted"> ({b.kinship})</span>}{" "}
        {b.informal ? (
          <span className="word">
            {b.informal.labels.join(" and ")}
            {b.informal.oneSided && <small className="muted"> ({b.informal.oneSided})</small>}
          </span>
        ) : (
          <span className="muted">no informal link now</span>
        )}
        {b.former.length > 0 && <small className="muted"> · {b.former.join(", ")}</small>}
        {b.cohabiting && <Badge>living together</Badge>}
        {b.twin && <Badge>{b.twin} twin</Badge>}
      </div>
      <dl className="bond-sides">
        <dt>This person</dt>
        <dd>
          {b.attitude.mine ?? <span className="muted">attitude not set</span>}
          {feelings(b.sentiments.mine) && <> · {feelings(b.sentiments.mine)}</>}
        </dd>
        <dt>{b.other.name}</dt>
        <dd>
          {b.attitude.theirs ?? <span className="muted">attitude not set</span>}
          {feelings(b.sentiments.theirs) && <> · {feelings(b.sentiments.theirs)}</>}
        </dd>
      </dl>
      {b.note && <p className="muted">{b.note}</p>}
      {b.timeline.length > 0 && (
        <details>
          <summary>Over time ({b.timeline.length})</summary>
          <ol className="timeline">
            {b.timeline.map((m, i) => (
              <li key={i}>
                <strong>{m.date}</strong> {m.text}
                {m.event && <> ({link(m.event)})</>}
                {m.note && <span className="muted"> — {m.note}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      <button className="link" onClick={onEdit}>
        edit
      </button>{" "}
      <button className="link" aria-label={`Remove relationship with ${b.other.name}`} onClick={onDelete}>
        remove
      </button>
      {editing && editor}
    </li>
  );
}

function SiblingLink({ personId, onDone }: { personId: string; onDone: () => void }) {
  const world = useWorldId();
  const refresh = useRefresh();
  const [other, setOther] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="card person-form"
      aria-label="Add a sibling"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!other) return setErr("Pick the sibling from the list that appears as you type.");
        try {
          await api.linkSiblings(world, personId, other);
          await refresh();
          onDone();
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <p className="muted">
        They will share an unnamed parent, so the rest of the family follows. Name that parent later with “say
        who”.
      </p>
      <EntryPicker world={world} label="Sibling" value={other} onPick={(h) => setOther(h?.id ?? null)} />
      <div className="row">
        <button type="submit">Add</button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}

/** Rename an unnamed parent, or say who it really is. */
function NameUnnamed({ id, label, onDone }: { id: string; label: string; onDone: () => void }) {
  const world = useWorldId();
  const refresh = useRefresh();
  const { to } = useCursor();
  const [name, setName] = useState(label);
  const [person, setPerson] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="card person-form"
      aria-label="Unnamed parent"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          if (person) await api.resolveUnnamedParent(world, id, person);
          else await api.updateUnnamedParent(world, id, name);
          await refresh();
          onDone();
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <label>
        Called{" "}
        <input aria-label="Unnamed parent name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="muted">
        Or pick who it really is: every child of this unnamed parent moves to them. To make a new person,{" "}
        <Link to={to("/new?type=character")}>create them</Link> first.
      </p>
      <EntryPicker
        world={world}
        label="Real parent"
        value={person}
        onPick={(h) => setPerson(h?.id ?? null)}
      />
      <div className="row">
        <button type="submit">Save</button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
