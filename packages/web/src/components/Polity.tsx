/**
 * Polities on an entry's page. On a polity: its rulers and offices, its members with their
 * standing, its overlords and subjects, the land it holds through them or has lost, and its
 * factions. On anyone else: the reigns, offices and standings they hold in polities.
 */
import { Fragment, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ACCESSIONS,
  type Accession,
  DEFAULT_STANDINGS,
  GROUP_STANDINGS,
  OBLIGATIONS,
  type Obligation,
  SUBJECT_KINDS,
  type SubjectKind,
  memberKind,
} from "@lore/core";
import {
  type EntryView,
  type MemberGroup,
  type MembershipView,
  type OfficeView,
  type PolityRow,
  type Ref,
  type ReignView,
  type SubjectLinkView,
  api,
} from "../api.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { isA } from "../time.js";
import { EntryPicker } from "./EntryPicker.js";

type LinkFn = (r: Ref) => React.ReactNode;

const HOW_LABELS: Record<Accession, string> = {
  inheritance: "by inheritance",
  election: "by election",
  conquest: "by conquest",
  appointment: "by appointment",
  usurpation: "by usurpation",
  regency: "as regent",
  other: "",
};

/** "A", "A and B", "A, B and C", with links. */
function names(refs: Ref[], link: LinkFn): React.ReactNode {
  return refs.map((r, i) => (
    <Fragment key={r.id}>
      {i > 0 && (i === refs.length - 1 ? " and " : ", ")}
      {link(r)}
    </Fragment>
  ));
}

function useRefresh() {
  const world = useWorldId();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["view", world] }),
      qc.invalidateQueries({ queryKey: ["counts", world] }),
    ]);
}

function Dates({ x }: { x: { time: string | null } }) {
  return x.time ? <small className="muted"> {x.time}</small> : null;
}

/** Edit and remove buttons on one row. */
function RowActions({
  kind,
  id,
  label,
  onEdit,
  onDone,
}: {
  kind: PolityRow;
  id: string;
  label: string;
  onEdit: () => void;
  onDone: (message: string) => void;
}) {
  const world = useWorldId();
  return (
    <>
      {" "}
      <button className="link" onClick={onEdit} aria-label={`Edit ${label}`}>
        Edit
      </button>
      <button
        className="link"
        aria-label={`Remove ${label}`}
        onClick={async () => {
          await api.deletePolityRow(world, kind, id);
          onDone("Removed.");
        }}
      >
        ×
      </button>
    </>
  );
}

/** The shared state of a section: which row is being edited, and the last message. */
function useEditing<T extends { id: string }>() {
  const refresh = useRefresh();
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return {
    editing,
    notice,
    start: (x: T | "new") => {
      setEditing(x);
      setNotice(null);
    },
    done: async (message: string | null) => {
      setEditing(null);
      setNotice(message);
      await refresh();
    },
  };
}

function Notice({ text }: { text: string | null }) {
  return text ? (
    <p className="notice" role="status">
      {text}
    </p>
  ) : null;
}

/** Shared bottom of every form: dates, note, error, buttons. */
function FormEnd({
  time,
  setTime,
  note,
  setNote,
  err,
  editing,
  onCancel,
  what,
}: {
  time: string;
  setTime: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  err: string | null;
  editing: boolean;
  onCancel: () => void;
  what: string;
}) {
  return (
    <>
      <label>
        When{" "}
        <input
          aria-label={`When, ${what}`}
          placeholder="e.g. 1598..1685, empty while both exist"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      <label>
        Note <input aria-label={`Note, ${what}`} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <div className="row">
        <button type="submit">{editing ? "Save" : "Add"}</button>
        <button type="button" className="link" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}

/** Run a save, and report a refusal in the form. */
function useSave(kind: PolityRow, id: string | null, onDone: (m: string | null) => void) {
  const world = useWorldId();
  const [err, setErr] = useState<string | null>(null);
  return {
    err,
    save: async (input: Parameters<typeof api.savePolityRow>[3], message: string) => {
      try {
        await api.savePolityRow(world, kind, id, input);
        onDone(message);
      } catch (ex) {
        setErr((ex as Error).message);
      }
    },
  };
}

export function PolitySections({ view, link }: { view: EntryView; link: LinkFn }) {
  const p = view.polity;
  if (p.polity) return <PolityPage view={view} link={link} />;
  if (p.group)
    return (
      <>
        <GroupPage view={view} link={link} />
        <HolderSections view={view} link={link} />
      </>
    );
  return <HolderSections view={view} link={link} />;
}

/** A group's offices and members: an order's grand master, a guild's masters. */
function GroupPage({ view, link }: { view: EntryView; link: LinkFn }) {
  const { allDates } = useCursor();
  const g = view.polity.group!;
  const self: Ref = { id: view.entry.id, name: view.entry.name, type: view.entry.type };
  const offices = useEditing<OfficeView>();
  const shown = allDates ? g.offices : g.offices.filter((o) => o.current);
  return (
    <>
      <section aria-label="Offices">
        <h2>Offices</h2>
        {shown.length === 0 ? (
          <p className="muted">No offices held at this date.</p>
        ) : (
          <ul aria-label="Offices">
            {shown.map((o) => (
              <li key={o.id} className={o.current ? "current" : ""}>
                {o.office}: {link(o.holder)}
                <Dates x={o} />
                {o.note && <span className="muted"> {o.note}</span>}
                <RowActions
                  kind="offices"
                  id={o.id}
                  label={`${o.office} ${o.holder.name}`}
                  onEdit={() => offices.start(o)}
                  onDone={offices.done}
                />
              </li>
            ))}
          </ul>
        )}
        <Notice text={offices.notice} />
        {offices.editing ? (
          <OfficeForm
            key={offices.editing === "new" ? "new" : offices.editing.id}
            polity={self}
            initial={offices.editing === "new" ? null : offices.editing}
            onDone={offices.done}
          />
        ) : (
          <button onClick={() => offices.start("new")}>Add an office</button>
        )}
      </section>
      <Members groups={g.members} link={link} self={self} extra={g.ranks} empty="No members yet." />
    </>
  );
}

function Issues({ issues }: { issues: EntryView["polity"]["issues"] }) {
  if (!issues.length) return null;
  return (
    <ul className="warnings" aria-label="Polity warnings">
      {issues.map((i, n) => (
        <li key={n} className="warning" data-testid={`polity-issue-${i.code}`}>
          {i.message}
        </li>
      ))}
    </ul>
  );
}

function PolityPage({ view, link }: { view: EntryView; link: LinkFn }) {
  const { allDates } = useCursor();
  const p = view.polity.polity!;
  const self: Ref = { id: view.entry.id, name: view.entry.name, type: view.entry.type };
  const reigns = useEditing<ReignView>();
  const offices = useEditing<OfficeView>();
  const [allReigns, setAllReigns] = useState(false);
  const shownOffices = allDates ? p.offices : p.offices.filter((o) => o.current);
  const reignLine = (r: ReignView) => (
    <>
      {names(r.rulers, link)}
      {(r.title || (r.how && HOW_LABELS[r.how])) && (
        <span className="muted">
          {" "}
          ({[r.title, r.how ? HOW_LABELS[r.how] : ""].filter(Boolean).join(", ")})
        </span>
      )}
      <Dates x={r} />
      {r.note && <span className="muted"> {r.note}</span>}
    </>
  );

  return (
    <>
      <section aria-label="Rulership">
        <h2>Rulership</h2>
        <Issues issues={view.polity.issues} />
        <p data-testid="current-reign">
          <strong>Ruler: </strong>
          {p.reign ? reignLine(p.reign) : <span className="muted">nobody at this date</span>}
        </p>
        {p.reigns.length > 0 && (
          <button className="link" onClick={() => setAllReigns(!allReigns)}>
            {allReigns ? "Hide the list of rulers" : `Every ruler (${p.reigns.length})`}
          </button>
        )}
        {(allReigns || allDates) && (
          <ol className="reigns" aria-label="Rulers">
            {p.reigns.map((r) => (
              <li key={r.id} className={r.current ? "current" : ""}>
                {reignLine(r)}
                <RowActions
                  kind="reigns"
                  id={r.id}
                  label={`reign of ${r.rulers.map((x) => x.name).join(" and ")}`}
                  onEdit={() => reigns.start(r)}
                  onDone={reigns.done}
                />
              </li>
            ))}
          </ol>
        )}
        <Notice text={reigns.notice} />
        {reigns.editing ? (
          <ReignForm
            key={reigns.editing === "new" ? "new" : reigns.editing.id}
            polity={self}
            initial={reigns.editing === "new" ? null : reigns.editing}
            onDone={reigns.done}
          />
        ) : (
          <button onClick={() => reigns.start("new")}>Add a reign</button>
        )}

        <h3>Offices</h3>
        {shownOffices.length === 0 ? (
          <p className="muted">No council seats or court positions held at this date.</p>
        ) : (
          <ul aria-label="Offices">
            {shownOffices.map((o) => (
              <li key={o.id} className={o.current ? "current" : ""}>
                {o.office}: {link(o.holder)}
                <Dates x={o} />
                {o.note && <span className="muted"> {o.note}</span>}
                <RowActions
                  kind="offices"
                  id={o.id}
                  label={`${o.office} ${o.holder.name}`}
                  onEdit={() => offices.start(o)}
                  onDone={offices.done}
                />
              </li>
            ))}
          </ul>
        )}
        <Notice text={offices.notice} />
        {offices.editing ? (
          <OfficeForm
            key={offices.editing === "new" ? "new" : offices.editing.id}
            polity={self}
            initial={offices.editing === "new" ? null : offices.editing}
            onDone={offices.done}
          />
        ) : (
          <button onClick={() => offices.start("new")}>Add an office</button>
        )}
      </section>
      <Members
        groups={p.members}
        link={link}
        self={self}
        empty="No cultures, faiths, estates or people with a standing yet."
      />
      <Realm view={view} link={link} self={self} />
      {p.factions.length > 0 && (
        <section aria-label="Factions">
          <h2>Factions</h2>
          <ul>
            {p.factions.map((f) => (
              <li key={f.id} className={f.current ? "current" : ""}>
                {link(f)} {f.time && <small className="muted">{f.time}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Members({
  groups: memberGroups,
  link,
  self,
  extra = [],
  empty,
}: {
  groups: MemberGroup[];
  link: LinkFn;
  self: Ref;
  /** Standings to offer first (a group's ranks). */
  extra?: string[];
  empty: string;
}) {
  const { allDates } = useCursor();
  const edit = useEditing<MembershipView>();
  const [showAll, setShowAll] = useState(false);
  const all = allDates || showAll;
  const total = memberGroups.reduce((n, g) => n + g.members.length, 0);
  const groups = memberGroups
    .map((g) => ({ ...g, members: all ? g.members : g.members.filter((m) => m.current) }))
    .filter((g) => g.members.length);

  return (
    <section aria-label="Members">
      <h2>Members</h2>
      {groups.length === 0 ? (
        <p className="muted">{total ? "No members at this date." : empty}</p>
      ) : (
        <dl className="layers">
          {groups.map((g) => (
            <Fragment key={g.kind}>
              <dt>{g.label}</dt>
              <dd>
                <ul>
                  {g.members.map((m) => (
                    <li key={m.id} className={m.current ? "current" : "past"} data-testid="member">
                      {link(m.member)} <span className="muted">({m.standing})</span>
                      <Dates x={m} />
                      {m.presence.length > 0 && (
                        <small className="muted">
                          {" "}
                          ·{" "}
                          {m.presence.map((x, i) => (
                            <Fragment key={i}>
                              {i > 0 && ", "}
                              {x.strength}
                              {x.share !== null && ` ${x.share}%`} in {x.place.name}
                            </Fragment>
                          ))}
                        </small>
                      )}
                      {m.note && <span className="muted"> {m.note}</span>}
                      <RowActions
                        kind="memberships"
                        id={m.id}
                        label={`${m.member.name} as ${m.standing}`}
                        onEdit={() => edit.start(m)}
                        onDone={edit.done}
                      />
                    </li>
                  ))}
                </ul>
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {!allDates && total > 0 && (
        <button className="link" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Only this date" : `Every date (${total})`}
        </button>
      )}
      <Notice text={edit.notice} />
      {edit.editing ? (
        <MemberForm
          key={edit.editing === "new" ? "new" : edit.editing.id}
          polity={self}
          extra={extra}
          initial={edit.editing === "new" ? null : edit.editing}
          onDone={edit.done}
        />
      ) : (
        <button onClick={() => edit.start("new")}>Add a member</button>
      )}
    </section>
  );
}

/** Overlords, subjects, land held through subjects, and land lost. */
function Realm({ view, link, self }: { view: EntryView; link: LinkFn; self: Ref }) {
  const { allDates } = useCursor();
  const p = view.polity.polity!;
  const edit = useEditing<SubjectLinkView>();
  const now = (xs: SubjectLinkView[]) => (allDates ? xs : xs.filter((x) => x.current));
  const overlords = now(p.overlords);
  const subjects = now(p.subjects);
  const line = (s: SubjectLinkView, other: Ref, label: string) => (
    <li key={s.id} className={s.current ? "current" : ""} data-testid="subject-link">
      {link(other)}{" "}
      <span className="muted">
        ({s.kind}, {s.obligation} obligation)
      </span>
      <Dates x={s} />
      {s.terms && <span className="muted"> Terms: {s.terms}</span>}
      {s.note && <span className="muted"> {s.note}</span>}
      <RowActions
        kind="subject-links"
        id={s.id}
        label={label}
        onEdit={() => edit.start(s)}
        onDone={edit.done}
      />
    </li>
  );
  const empty = !overlords.length && !subjects.length && !p.throughSubjects.length && !p.lost.length;

  return (
    <section aria-label="Realm">
      <h2>Overlords and subjects</h2>
      {empty && <p className="muted">Under no other polity, and none under it, at this date.</p>}
      {overlords.length > 0 && (
        <>
          <h3>Under</h3>
          <ul>{overlords.map((s) => line(s, s.overlord, `link to ${s.overlord.name}`))}</ul>
        </>
      )}
      {subjects.length > 0 && (
        <>
          <h3>Subjects</h3>
          <ul>{subjects.map((s) => line(s, s.subject, `link to ${s.subject.name}`))}</ul>
        </>
      )}
      {p.throughSubjects.length > 0 && (
        <>
          <h3>Held through subjects</h3>
          <ul className="inline" data-testid="through-subjects">
            {p.throughSubjects.map((x) => (
              <li key={`${x.place.id}:${x.via.id}`}>
                {link(x.place)} <small className="muted">through {x.via.name}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {p.lost.length > 0 && (
        <>
          <h3>Lost territory</h3>
          <ul className="inline" data-testid="lost-territory">
            {p.lost.map((x) => (
              <li key={x.place.id}>
                {link(x.place)} {x.until && <small className="muted">{x.until}</small>}
              </li>
            ))}
          </ul>
        </>
      )}
      <Notice text={edit.notice} />
      {edit.editing ? (
        <SubjectForm
          key={edit.editing === "new" ? "new" : edit.editing.id}
          self={self}
          initial={edit.editing === "new" ? null : edit.editing}
          onDone={edit.done}
        />
      ) : (
        <button onClick={() => edit.start("new")}>Add an overlord or a subject</button>
      )}
    </section>
  );
}

/** On a person, a dynasty, a culture...: reigns, offices and standings in polities. */
function HolderSections({ view, link }: { view: EntryView; link: LinkFn }) {
  const { ruled, officesHeld, standings, issues } = view.polity;
  if (!ruled.length && !officesHeld.length && !standings.length) return null;
  return (
    <section aria-label="Reigns and standings">
      <h2>In polities</h2>
      <Issues issues={issues} />
      <ul>
        {ruled.map((r) => (
          <li key={r.id} className={r.current ? "current" : ""} data-testid="ruled">
            {r.title ?? "Ruler"} of {link(r.polity)}
            {r.rulers.length > 1 && (
              <span className="muted">
                {" "}
                with{" "}
                {names(
                  r.rulers.filter((x) => x.id !== view.entry.id),
                  link,
                )}
              </span>
            )}
            {r.how && HOW_LABELS[r.how] && <span className="muted"> {HOW_LABELS[r.how]}</span>}
            <Dates x={r} />
          </li>
        ))}
        {officesHeld.map((o) => (
          <li key={o.id} className={o.current ? "current" : ""}>
            {o.office} of {link(o.polity)}
            <Dates x={o} />
          </li>
        ))}
        {standings.map((m) => (
          <li key={m.id} className={m.current ? "current" : ""} data-testid="standing">
            {m.standing[0]?.toUpperCase()}
            {m.standing.slice(1)} in {link(m.polity)}
            <Dates x={m} />
            {m.note && <span className="muted"> {m.note}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* -------------------------------- forms ------------------------------- */

function ReignForm({
  polity,
  initial,
  onDone,
}: {
  polity: Ref;
  initial: ReignView | null;
  onDone: (m: string | null) => void;
}) {
  const world = useWorldId();
  const [rulers, setRulers] = useState<(Ref | null)[]>(initial ? initial.rulers : [null]);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [how, setHow] = useState<Accession | "">(initial?.how ?? "");
  const [time, setTime] = useState(initial?.timeText ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const { err, save } = useSave("reigns", initial?.id ?? null, onDone);
  return (
    <form
      className="card coverage-form"
      aria-label="Reign"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          {
            polity: polity.id,
            rulers: rulers.filter((r): r is Ref => !!r).map((r) => r.id),
            title,
            how: how || null,
            time,
            note,
          },
          initial ? "Reign saved." : "Reign added.",
        );
      }}
    >
      {rulers.map((r, i) => (
        <EntryPicker
          key={i}
          world={world}
          label={`Ruler ${i + 1}`}
          placeholder="A person, a dynasty, a council…"
          value={r?.name ?? null}
          onPick={(h) =>
            setRulers(
              rulers.map((x, j) => (j === i ? (h ? { id: h.id, name: h.title, type: h.type } : null) : x)),
            )
          }
        />
      ))}
      <button type="button" className="link" onClick={() => setRulers([...rulers, null])}>
        Add a co-ruler
      </button>
      <label>
        Title{" "}
        <input
          aria-label="Ruler's title"
          placeholder="King, Queen, Doge…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Came to power{" "}
        <select
          aria-label="How they came to power"
          value={how}
          onChange={(e) => setHow(e.target.value as Accession)}
        >
          <option value="">not said</option>
          {ACCESSIONS.map((a) => (
            <option key={a} value={a}>
              {HOW_LABELS[a] || a}
            </option>
          ))}
        </select>
      </label>
      <FormEnd
        what="reign"
        time={time}
        setTime={setTime}
        note={note}
        setNote={setNote}
        err={err}
        editing={!!initial}
        onCancel={() => onDone(null)}
      />
    </form>
  );
}

function OfficeForm({
  polity,
  initial,
  onDone,
}: {
  polity: Ref;
  initial: OfficeView | null;
  onDone: (m: string | null) => void;
}) {
  const world = useWorldId();
  const [office, setOffice] = useState(initial?.office ?? "");
  const [holder, setHolder] = useState<string | null>(initial?.holder.id ?? null);
  const [time, setTime] = useState(initial?.timeText ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const { err, save } = useSave("offices", initial?.id ?? null, onDone);
  return (
    <form
      className="card coverage-form"
      aria-label="Office"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          { polity: polity.id, office, holder: holder ?? "", time, note },
          initial ? "Office saved." : "Office added.",
        );
      }}
    >
      <label>
        Office{" "}
        <input
          aria-label="Office"
          placeholder="Chancellor, Grand Vizier…"
          value={office}
          onChange={(e) => setOffice(e.target.value)}
          required
        />
      </label>
      <EntryPicker
        world={world}
        label="Office holder"
        value={initial?.holder.name ?? null}
        onPick={(h) => setHolder(h?.id ?? null)}
      />
      <FormEnd
        what="office"
        time={time}
        setTime={setTime}
        note={note}
        setNote={setNote}
        err={err}
        editing={!!initial}
        onCancel={() => onDone(null)}
      />
    </form>
  );
}

/** What can belong to a group: people, and other groups, faiths or peoples. */
const GROUP_MEMBER_TYPES = ["person", "group", "religion", "species"];

function MemberForm({
  polity,
  initial,
  onDone,
  extra = [],
}: {
  polity: Ref;
  initial: MembershipView | null;
  onDone: (m: string | null) => void;
  extra?: string[];
}) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const [member, setMember] = useState<Ref | null>(initial?.member ?? null);
  const [standing, setStanding] = useState(initial?.standing ?? "");
  const [time, setTime] = useState(initial?.timeText ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const { err, save } = useSave("memberships", initial?.id ?? null, onDone);
  const kind = member && info ? memberKind(member.type, (t, a) => isA(info.types, t, a)) : null;
  const isGroup = info ? isA(info.types, polity.type, "group") : false;
  // In a group, people take its ranks and standings (Grand master, novice, honorary...).
  const suggestions = [
    ...new Set([
      ...extra,
      ...(isGroup && (!kind || kind === "person")
        ? GROUP_STANDINGS
        : kind
          ? DEFAULT_STANDINGS[kind]
          : Object.values(DEFAULT_STANDINGS).flat()),
    ]),
  ];
  return (
    <form
      className="card coverage-form"
      aria-label="Member"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          { polity: polity.id, member: member?.id ?? "", standing, time, note },
          initial ? "Member saved." : "Member added.",
        );
      }}
    >
      <EntryPicker
        world={world}
        label="Member"
        placeholder={isGroup ? "A person or another group…" : "A culture, a faith, an estate, a person…"}
        {...(isGroup ? { types: GROUP_MEMBER_TYPES } : {})}
        value={initial?.member.name ?? null}
        onPick={(h) => setMember(h ? { id: h.id, name: h.title, type: h.type } : null)}
      />
      <label>
        Standing{" "}
        <input
          aria-label="Standing"
          list="standing-suggestions"
          placeholder={suggestions[0]}
          value={standing}
          onChange={(e) => setStanding(e.target.value)}
          required
        />
        <datalist id="standing-suggestions">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <FormEnd
        what="member"
        time={time}
        setTime={setTime}
        note={note}
        setNote={setNote}
        err={err}
        editing={!!initial}
        onCancel={() => onDone(null)}
      />
    </form>
  );
}

function SubjectForm({
  self,
  initial,
  onDone,
}: {
  self: Ref;
  initial: SubjectLinkView | null;
  onDone: (m: string | null) => void;
}) {
  const world = useWorldId();
  const [direction, setDirection] = useState<"under" | "over">(
    initial && initial.overlord.id === self.id ? "over" : "under",
  );
  const otherInitial = initial
    ? initial.overlord.id === self.id
      ? initial.subject
      : initial.overlord
    : null;
  const [other, setOther] = useState<string | null>(otherInitial?.id ?? null);
  const [kind, setKind] = useState<SubjectKind>(initial?.kind ?? "vassal");
  const [obligation, setObligation] = useState<Obligation>(initial?.obligation ?? "normal");
  const [terms, setTerms] = useState(initial?.terms ?? "");
  const [time, setTime] = useState(initial?.timeText ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const { err, save } = useSave("subject-links", initial?.id ?? null, onDone);
  return (
    <form
      className="card coverage-form"
      aria-label="Subject link"
      onSubmit={(e) => {
        e.preventDefault();
        const o = other ?? "";
        void save(
          {
            subject: direction === "under" ? self.id : o,
            overlord: direction === "under" ? o : self.id,
            kind,
            obligation,
            terms,
            time,
            note,
          },
          initial ? "Link saved." : "Link added.",
        );
      }}
    >
      <label>
        {self.name}{" "}
        <select
          aria-label="Direction"
          value={direction}
          onChange={(e) => setDirection(e.target.value as "under" | "over")}
        >
          <option value="under">is under</option>
          <option value="over">has as subject</option>
        </select>
      </label>
      <EntryPicker
        world={world}
        label="Other polity"
        value={otherInitial?.name ?? null}
        onPick={(h) => setOther(h?.id ?? null)}
      />
      <label>
        As{" "}
        <select
          aria-label="Kind of link"
          value={kind}
          onChange={(e) => setKind(e.target.value as SubjectKind)}
        >
          {SUBJECT_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <label>
        Obligation{" "}
        <select
          aria-label="Obligation"
          value={obligation}
          onChange={(e) => setObligation(e.target.value as Obligation)}
        >
          {OBLIGATIONS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <label>
        Terms{" "}
        <input
          aria-label="Terms"
          placeholder="Tribute, troops, autonomy…"
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
        />
      </label>
      <FormEnd
        what="subject link"
        time={time}
        setTime={setTime}
        note={note}
        setNote={setNote}
        err={err}
        editing={!!initial}
        onCancel={() => onDone(null)}
      />
    </form>
  );
}
