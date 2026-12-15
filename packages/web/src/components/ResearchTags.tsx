/**
 * Research tags on an entry's page: tags added by hand (Catherine de' Medici with Paris, from
 * 1533 to 1589), and below them the tags that follow from the entry's links (her memberships,
 * her places of birth and death), so list filters on Paris, France or Europe find her.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api.js";
import { useCursor, useWorldId } from "../hooks.js";
import { EntryPicker } from "./EntryPicker.js";

export function ResearchTags({ entryId }: { entryId: string }) {
  const world = useWorldId();
  const qc = useQueryClient();
  const { cursor, allDates, to } = useCursor();
  const t = cursor.ok && !allDates ? cursor.t : undefined;
  const { data } = useQuery({
    queryKey: ["research", world, entryId, t],
    queryFn: () => api.researchTags(world, entryId, t),
    placeholderData: (prev) => prev,
  });
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["research", world] }),
      qc.invalidateQueries({ queryKey: ["entries", world] }),
      qc.invalidateQueries({ queryKey: ["linked", world] }),
    ]);
  if (!data) return null;
  const shown = <T extends { current: boolean }>(xs: T[]) =>
    t === undefined ? xs : xs.filter((x) => x.current);
  const manual = shown(data.manual);
  const auto = shown(data.auto);
  const hidden = data.manual.length - manual.length;

  return (
    <section aria-label="Research tags" className="research-tags">
      <h2>Research tags</h2>
      {notice && (
        <p className="error" role="alert">
          {notice}
        </p>
      )}
      {manual.length === 0 && !adding && (
        <p className="muted">
          No tags of your own{hidden ? ` at this date (${hidden} at other dates)` : ""}. Tag this entry with a
          place, a group or any entry, and list filters on it, or on anything around it, will find this one.
        </p>
      )}
      {manual.length > 0 && (
        <ul className="chips" aria-label="Tags added by hand">
          {manual.map((m) => (
            <li key={m.id} className="chip" data-testid="research-tag">
              <Link to={to(`/e/${m.target.id}`)}>{m.target.name}</Link>
              {m.timeText && <small className="muted"> {m.timeText}</small>}{" "}
              <button
                className="link"
                aria-label={`Remove tag ${m.target.name}`}
                onClick={async () => {
                  await api.deleteResearchTag(world, m.id);
                  await refresh();
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form
          className="research-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!target) return setNotice("Choose an entry to tag with.");
            try {
              await api.addResearchTag(world, {
                entry: entryId,
                target: target.id,
                ...(time ? { time } : {}),
              });
              setNotice(null);
              setAdding(false);
              setTarget(null);
              setTime("");
              await refresh();
            } catch (ex) {
              setNotice((ex as Error).message);
            }
          }}
        >
          <EntryPicker
            world={world}
            label="Tag with"
            placeholder="A place, a group, any entry…"
            value={target?.id ?? null}
            onPick={(h) => setTarget(h ? { id: h.id, name: h.title } : null)}
          />
          <label>
            When{" "}
            <input
              aria-label="Tag dates"
              placeholder="always, or 1533..1589"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <button type="submit">Add tag</button>
          <button type="button" className="link" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button className="link" onClick={() => setAdding(true)}>
          + Add a research tag
        </button>
      )}
      {auto.length > 0 && (
        <>
          <h3>Also tagged, from its links</h3>
          <ul className="chips muted" aria-label="Automatic tags">
            {auto.map((a) => (
              <li key={a.target.id} className="chip auto" data-testid="auto-tag">
                <Link to={to(`/e/${a.target.id}`)}>{a.target.name}</Link> <small>{a.via.join(", ")}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
