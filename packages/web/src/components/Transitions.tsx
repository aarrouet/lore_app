/**
 * Transitions on an entry's page: how it began and ended (split, merger, absorption...), what it
 * lost or gained on the way, its lineage, and the form that adds or edits a transition.
 */
import { Fragment, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { TRANSITION_KINDS, TRANSITION_RULES, type TransitionKind } from "@lore/core";
import { type EntryView, type Ref, type TransitionView, api } from "../api.js";
import { useWorldId } from "../hooks.js";
import { EntryPicker } from "./EntryPicker.js";

type LinkFn = (r: Ref) => React.ReactNode;

export const KIND_LABELS: Record<TransitionKind, string> = {
  split: "Split",
  breakaway: "Breakaway",
  absorption: "Absorption",
  merger: "Merger",
  succession: "Succession",
  partition: "Partition",
  dissolution: "Dissolution",
  syncretism: "Syncretism",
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

/** One sentence saying what a transition meant for the entry `self`. */
export function TransitionSentence({
  tr,
  self,
  link,
  faith = false,
}: {
  tr: TransitionView;
  self: string;
  link: LinkFn;
  /** A religion or faith: a breakaway reads as a heresy or sect, not lost land. */
  faith?: boolean;
}) {
  const others = (xs: Ref[]) => xs.filter((x) => x.id !== self);
  const before = names(tr.before, link);
  const after = names(tr.after, link);
  let text: React.ReactNode;
  if (tr.role === "origin") {
    text =
      tr.kind === "split" ? (
        <>Formed when {before} split</>
      ) : tr.kind === "breakaway" ? (
        <>Broke away from {before}</>
      ) : tr.kind === "merger" ? (
        <>Formed by the merger of {before}</>
      ) : tr.kind === "syncretism" ? (
        <>Formed by blending {before}</>
      ) : (
        <>Succeeded {before}</>
      );
  } else if (tr.role === "fate") {
    const partners = others(tr.before);
    text =
      tr.kind === "split" ? (
        <>Split into {after}</>
      ) : tr.kind === "absorption" ? (
        <>Absorbed by {after}</>
      ) : tr.kind === "merger" ? (
        <>
          Merged {partners.length > 0 && <>with {names(partners, link)} </>}into {after}
        </>
      ) : tr.kind === "succession" ? (
        <>Succeeded by {after}</>
      ) : tr.kind === "partition" ? (
        <>Partitioned between {after}</>
      ) : (
        <>Dissolved</>
      );
  } else if (tr.role === "lost") {
    const partners = others(tr.before);
    text =
      tr.kind === "syncretism" ? (
        <>
          Blended {partners.length > 0 && <>with {names(partners, link)} </>}into {after}
        </>
      ) : faith ? (
        <>Gave rise to {after}, which broke away</>
      ) : (
        <>Lost {after}, which broke away</>
      );
  } else {
    text =
      tr.kind === "partition" ? (
        <>Took a share of {before} when it was partitioned</>
      ) : (
        <>Absorbed {before}</>
      );
  }
  const notes = [...tr.before, ...tr.after].filter((x) => x.note);
  return (
    <span className="transition-sentence">
      {text}
      {tr.date && <small className="muted"> ({tr.date})</small>}
      {tr.event && <>, at {link(tr.event)}</>}.{tr.note && <span className="muted"> {tr.note}</span>}
      {notes.map((x) => (
        <span key={x.id} className="muted">
          {" "}
          {x.name}: {x.note}.
        </span>
      ))}
    </span>
  );
}

/** The "Transitions" section: every transition of the entry, its lineage, and the form. */
export function TransitionsSection({
  view,
  link,
  canAdd,
}: {
  view: EntryView;
  link: LinkFn;
  /** Places and groups can have transitions; other entries only show existing ones. */
  canAdd: boolean;
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  const self = view.entry.id;
  const [editing, setEditing] = useState<TransitionView | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const all = [view.origin, ...view.changes, view.fate].filter((x): x is TransitionView => x !== null);
  const { predecessors, successors } = view.lineage;
  if (!canAdd && all.length === 0) return null;

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["view", world] }),
      qc.invalidateQueries({ queryKey: ["entry", world] }),
      qc.invalidateQueries({ queryKey: ["counts", world] }),
    ]);

  return (
    <section aria-label="Transitions">
      <h2>Transitions</h2>
      {all.length === 0 && <p className="muted">No splits, mergers or other transitions yet.</p>}
      <ul className="transitions">
        {all.map((tr) => (
          <li key={tr.id} data-testid={`transition-${tr.role}`}>
            <strong>{KIND_LABELS[tr.kind]}.</strong>{" "}
            <TransitionSentence tr={tr} self={self} link={link} faith={view.isFaith} />{" "}
            <button className="link" onClick={() => setEditing(tr)}>
              Edit
            </button>
            <button
              className="link"
              aria-label={`Remove ${KIND_LABELS[tr.kind].toLowerCase()}`}
              onClick={async () => {
                await api.deleteTransition(world, tr.id);
                setNotice("Transition removed. The entries keep their dates.");
                await refresh();
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {(predecessors.length > 0 || successors.length > 0) && (
        <dl className="lineage" aria-label="Lineage">
          {predecessors.length > 0 && (
            <>
              <dt>Came from</dt>
              <dd>
                {predecessors.map((p, i) => (
                  <Fragment key={p.id}>
                    {i > 0 && " ← "}
                    {link(p)}
                  </Fragment>
                ))}
              </dd>
            </>
          )}
          {successors.length > 0 && (
            <>
              <dt>Led to</dt>
              <dd>
                {successors.map((p, i) => (
                  <Fragment key={p.id}>
                    {i > 0 && " → "}
                    {link(p)}
                  </Fragment>
                ))}
              </dd>
            </>
          )}
        </dl>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {editing ? (
        <TransitionForm
          key={editing === "new" ? "new" : editing.id}
          entryId={self}
          initial={editing === "new" ? null : editing}
          onDone={async (message) => {
            setEditing(null);
            setNotice(message);
            await refresh();
          }}
        />
      ) : (
        canAdd && (
          <button
            onClick={() => {
              setEditing("new");
              setNotice(null);
            }}
          >
            Add a transition
          </button>
        )
      )}
    </section>
  );
}

interface Side {
  entry: string | null;
  note: string;
}

/** Add or edit a transition. A new one starts with this entry on the "before" side. */
function TransitionForm({
  entryId,
  initial,
  onDone,
}: {
  entryId: string;
  initial: TransitionView | null;
  onDone: (message: string | null) => void;
}) {
  const world = useWorldId();
  const [kind, setKind] = useState<TransitionKind>(initial?.kind ?? "split");
  const [date, setDate] = useState(initial?.dateText ?? "");
  const toSides = (xs: { id: string; note: string | null }[]) =>
    xs.map((x) => ({ entry: x.id, note: x.note ?? "" }));
  const [before, setBefore] = useState<Side[]>(
    initial ? toSides(initial.before) : [{ entry: entryId, note: "" }],
  );
  const [after, setAfter] = useState<Side[]>(initial ? toSides(initial.after) : [{ entry: null, note: "" }]);
  const [event, setEvent] = useState<string | null>(initial?.event?.id ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [syncDates, setSyncDates] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const rule = TRANSITION_RULES[kind];

  const sideEditor = (label: string, sides: Side[], set: (s: Side[]) => void, [, max]: [number, number]) => (
    <fieldset className="transition-side">
      <legend>{label}</legend>
      {sides.map((s, i) => (
        <div key={i} className="row">
          <EntryPicker
            world={world}
            label={`${label} ${i + 1}`}
            value={s.entry}
            onPick={(h) => set(sides.map((x, j) => (j === i ? { ...x, entry: h?.id ?? null } : x)))}
          />
          <input
            aria-label={`${label} ${i + 1} note`}
            placeholder="Note, e.g. keeps the capital"
            value={s.note}
            onChange={(e) => set(sides.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
          />
          <button
            type="button"
            className="link"
            aria-label={`Remove ${label} ${i + 1}`}
            onClick={() => set(sides.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </div>
      ))}
      {sides.length < max && (
        <button type="button" onClick={() => set([...sides, { entry: null, note: "" }])}>
          Add to “{label}”
        </button>
      )}
    </fieldset>
  );

  return (
    <form
      className="card transition-form"
      aria-label="Transition"
      onSubmit={async (e) => {
        e.preventDefault();
        const clean = (xs: Side[]) =>
          xs
            .filter((x) => x.entry)
            .map((x) => ({ entry: x.entry!, ...(x.note.trim() ? { note: x.note.trim() } : {}) }));
        const input = {
          kind,
          date,
          before: clean(before),
          after: rule.after[1] === 0 ? [] : clean(after),
          event,
          note,
          syncDates,
        };
        try {
          const res = initial
            ? await api.updateTransition(world, initial.id, input)
            : await api.addTransition(world, input);
          const parts: string[] = [initial ? "Transition saved." : "Transition added."];
          if (res.changed.length) parts.push(`Dates updated: ${res.changed.join(", ")}.`);
          if (res.issues.length) parts.push(`Still to check: ${res.issues.map((i) => i.message).join(" ")}`);
          onDone(parts.join(" "));
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <label>
        Kind{" "}
        <select
          aria-label="Kind of transition"
          value={kind}
          onChange={(e) => setKind(e.target.value as TransitionKind)}
        >
          {TRANSITION_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
      </label>
      <p className="muted" data-testid="transition-explain">
        {rule.explain}
      </p>
      <label>
        Date{" "}
        <input
          aria-label="Transition date"
          placeholder="e.g. julian:843-08-10 or 1795"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </label>
      {sideEditor(rule.beforeEnds ? "Ends" : "Carries on", before, setBefore, rule.before)}
      {rule.after[1] > 0 &&
        sideEditor(rule.afterBegins ? "Begins" : "Takes over", after, setAfter, rule.after)}
      <EntryPicker
        world={world}
        label="Event (optional)"
        placeholder="Event, e.g. a treaty (optional)"
        value={event}
        onPick={(h) => setEvent(h?.id ?? null)}
      />
      <label>
        Note <input aria-label="Transition note" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={syncDates} onChange={(e) => setSyncDates(e.target.checked)} /> Update
        the entries’ dates to match
      </label>
      <div>
        <button type="submit">{initial ? "Save" : "Add"}</button>
        <button type="button" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
