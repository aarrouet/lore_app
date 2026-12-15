/**
 * An event's page sections: its sides, who took part (by side), its other places, the things and
 * ideas it touched, what it changed, and the warnings it raises.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type EventPartView, type EventSideView, type EventView, type Ref, api } from "../api.js";
import { useCursor, useWorldId } from "../hooks.js";
import { EntryPicker } from "./EntryPicker.js";

type Part = EventPartView["part"];

export function EventSections({
  entryId,
  event,
  link,
}: {
  entryId: string;
  event: EventView;
  link: (r: Ref) => React.ReactNode;
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["view", world] });
  const remove = async (id: string) => {
    await api.deleteEventPart(world, id);
    await refresh();
  };
  const sideNames = event.sides.map((s) => s.name);
  // Participants grouped by side, in the order of the sides; those on no side last.
  const bySide = [...sideNames, null].map((side) => ({
    side,
    result: event.sides.find((s) => s.name === side)?.result,
    forces: event.sides.find((s) => s.name === side)?.forces,
    people: event.participants.filter((p) => (p.side ?? null) === side),
  }));
  const partLine = (p: EventPartView) => (
    <li key={p.id}>
      {link(p.entry)}
      {p.role && <> ({p.role})</>}
      {p.outcome && <small className="muted"> {p.outcome}</small>}
      {p.note && <div className="muted">{p.note}</div>}{" "}
      <button className="link" aria-label={`Remove ${p.entry.name}`} onClick={() => remove(p.id)}>
        ×
      </button>
    </li>
  );

  return (
    <>
      {event.warnings.length > 0 && (
        <section aria-label="Event warnings" className="warnings">
          <h2>Worth checking</h2>
          <ul>
            {event.warnings.map((w) => (
              <li key={w} className="warning">
                {w}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Participants">
        <h2>Participants</h2>
        <SidesEditor entryId={entryId} sides={event.sides} results={event.suggestions.sideResults} />
        {bySide.map(({ side, result, forces, people }) =>
          side === null && !people.length ? null : (
            <div key={side ?? "-"} className="event-side" data-testid="event-side">
              {side !== null && (
                <h3>
                  {side}
                  {result && <small className="muted"> {result}</small>}
                  {forces !== undefined && (
                    <small className="muted"> · {forces.toLocaleString("en")} strong</small>
                  )}
                </h3>
              )}
              {side === null && sideNames.length > 0 && <h3 className="muted">On no side</h3>}
              <ul>{people.map(partLine)}</ul>
            </div>
          ),
        )}
        <AddPart entryId={entryId} part="participant" roles={event.suggestions.roles} sides={sideNames} />
      </section>
      <section aria-label="Places of the event">
        <h2>Other places</h2>
        {event.places.length > 0 && <ul>{event.places.map(partLine)}</ul>}
        <AddPart entryId={entryId} part="place" roles={event.suggestions.placeRoles} sides={[]} />
      </section>
      <section aria-label="Things and ideas">
        <h2>Things and ideas</h2>
        {event.things.length > 0 && <ul>{event.things.map(partLine)}</ul>}
        <AddPart entryId={entryId} part="thing" roles={event.suggestions.thingRoles} sides={[]} />
      </section>
      <WhatChanged entryId={entryId} event={event} link={link} />
    </>
  );
}

const PART_LABELS: Record<Part, { add: string; pick: string; types?: string[] }> = {
  participant: { add: "+ Add a participant", pick: "Who took part" },
  place: { add: "+ Add a place", pick: "Place", types: ["place"] },
  thing: { add: "+ Add a thing or idea", pick: "Thing or idea", types: ["thing", "idea"] },
};

function AddPart({
  entryId,
  part,
  roles,
  sides,
}: {
  entryId: string;
  part: Part;
  roles: string[];
  sides: string[];
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [role, setRole] = useState("");
  const [side, setSide] = useState("");
  const [outcome, setOutcome] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const labels = PART_LABELS[part];
  const listId = `roles-${part}`;
  if (!open)
    return (
      <button className="link" onClick={() => setOpen(true)}>
        {labels.add}
      </button>
    );
  return (
    <form
      className="card event-part-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!who) return setErr("Pick an entry from the list that appears as you type.");
        try {
          await api.addEventPart(world, entryId, {
            entry: who,
            part,
            ...(role.trim() ? { role: role.trim() } : {}),
            ...(side ? { side } : {}),
            ...(outcome.trim() ? { outcome: outcome.trim() } : {}),
          });
          setOpen(false);
          setWho(null);
          setRole("");
          setOutcome("");
          setErr(null);
          await qc.invalidateQueries({ queryKey: ["view", world] });
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <EntryPicker
        world={world}
        label={labels.pick}
        value={who}
        onPick={(h) => setWho(h?.id ?? null)}
        {...(labels.types ? { types: labels.types } : {})}
      />
      <label>
        Role{" "}
        <input
          aria-label={`Role (${part})`}
          list={listId}
          value={role}
          onChange={(e) => setRole(e.target.value)}
        />
        <datalist id={listId}>
          {roles.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </label>
      {part === "participant" && sides.length > 0 && (
        <label>
          Side{" "}
          <select aria-label="Side" value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="">No side</option>
            {sides.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      )}
      {part === "participant" && (
        <label>
          What came of it{" "}
          <input
            aria-label="Outcome for them"
            placeholder="killed, crowned, exiled…"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
        </label>
      )}
      <button type="submit">Add</button>
      <button type="button" className="link" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </form>
  );
}

function SidesEditor({
  entryId,
  sides,
  results,
}: {
  entryId: string;
  sides: EventSideView[];
  results: string[];
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  const [rows, setRows] = useState<EventSideView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!rows)
    return (
      <button className="link" onClick={() => setRows(sides.length ? sides : [{ name: "" }, { name: "" }])}>
        {sides.length ? "Edit sides" : "+ Name the sides"}
      </button>
    );
  const set = (i: number, patch: Partial<EventSideView>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <form
      className="card sides-form"
      aria-label="Sides"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api.setEventSides(
            world,
            entryId,
            rows
              .filter((r) => r.name.trim())
              .map((r) => ({
                name: r.name.trim(),
                ...(r.result?.trim() ? { result: r.result.trim() } : {}),
                ...(r.forces !== undefined && !Number.isNaN(r.forces) ? { forces: r.forces } : {}),
              })),
          );
          setRows(null);
          setErr(null);
          await qc.invalidateQueries({ queryKey: ["view", world] });
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <datalist id="side-results">
        {results.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      {rows.map((r, i) => (
        <div key={i} className="side-row">
          <input
            aria-label={`Side ${i + 1} name`}
            placeholder="Catholic League"
            value={r.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <input
            aria-label={`Side ${i + 1} result`}
            placeholder="won, lost…"
            list="side-results"
            value={r.result ?? ""}
            onChange={(e) => set(i, { result: e.target.value })}
          />
          <input
            aria-label={`Side ${i + 1} forces`}
            placeholder="forces"
            type="number"
            min={0}
            value={r.forces ?? ""}
            onChange={(e) =>
              set(i, e.target.value === "" ? { forces: undefined } : { forces: Number(e.target.value) })
            }
          />
          <button
            type="button"
            className="link"
            aria-label={`Remove side ${i + 1}`}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => setRows([...rows, { name: "" }])}>
        + Another side
      </button>
      <button type="submit">Save sides</button>
      <button type="button" className="link" onClick={() => setRows(null)}>
        Cancel
      </button>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </form>
  );
}

function WhatChanged({
  entryId,
  event,
  link,
}: {
  entryId: string;
  event: EventView;
  link: (r: Ref) => React.ReactNode;
}) {
  const world = useWorldId();
  const qc = useQueryClient();
  const { cursor } = useCursor();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState("");
  const candidates = useQuery({
    queryKey: ["change-candidates", world, entryId],
    queryFn: () => api.changeCandidates(world, entryId, cursor.ok ? cursor.t : 0),
    enabled: open,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["view", world] });
    await qc.invalidateQueries({ queryKey: ["change-candidates", world, entryId] });
  };
  return (
    <section aria-label="What changed">
      <h2>What changed</h2>
      {event.changes.length === 0 && (
        <p className="muted">
          Nothing linked yet. Link a reign, a border, a membership or any dated change this event explains.
        </p>
      )}
      <ul>
        {event.changes.map((c) => (
          <li key={`${c.kind}:${c.row}`}>
            {c.text} {c.date && <small className="muted">{c.date}</small>} <small>{link(c.subject)}</small>{" "}
            <button
              className="link"
              aria-label={`Unlink ${c.text}`}
              onClick={async () => {
                await api.unlinkChange(world, entryId, c);
                await refresh();
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            const [kind, ...row] = pick.split(":");
            if (!kind || !row.length) return;
            await api.linkChange(world, entryId, { kind, row: row.join(":") });
            setPick("");
            setOpen(false);
            await refresh();
          }}
        >
          <label>
            Change{" "}
            <select aria-label="Change it explains" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">
                {candidates.isLoading
                  ? "Loading…"
                  : candidates.data?.items.length
                    ? "Changes dated near this event"
                    : "No dated change near this event"}
              </option>
              {(candidates.data?.items ?? []).map((c) => (
                <option key={`${c.kind}:${c.row}`} value={`${c.kind}:${c.row}`}>
                  {c.text}
                  {c.date ? ` (${c.date})` : ""}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!pick}>
            Link
          </button>
          <button type="button" className="link" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button className="link" onClick={() => setOpen(true)}>
          + Link a change it explains
        </button>
      )}
    </section>
  );
}
