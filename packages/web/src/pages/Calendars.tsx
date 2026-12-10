/**
 * Calendar settings. Each calendar is edited as JSON for now. Saving either keeps the dates as typed
 * (moments move) or keeps the moments (typed dates are rewritten).
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Calendar } from "@lore/core";
import { api } from "../api.js";
import { useWorld, useWorldId } from "../hooks.js";

export function Calendars() {
  const { data: world } = useWorld();
  if (!world) return null;
  return (
    <>
      <h1>Calendars</h1>
      <p className="muted">
        Every date is stored as a moment on the standard calendar ({world.standardCalendarId}). Days, hours
        and smaller units are the same everywhere; weeks, months and years belong to each calendar.
      </p>
      {world.calendars.map((c) => (
        <CalendarCard key={c.id} calendar={c} />
      ))}
    </>
  );
}

function CalendarCard({ calendar }: { calendar: Calendar }) {
  const world = useWorldId();
  const qc = useQueryClient();
  const [text, setText] = useState(JSON.stringify(calendar, null, 2));
  const [mode, setMode] = useState<"keep-labels" | "keep-moments">("keep-labels");
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    try {
      const r = await api.saveCalendar(world, JSON.parse(text), mode);
      setMessage(`Saved. ${r.reencoded} dates were updated.`);
      await qc.invalidateQueries({ queryKey: ["world", world] });
      await qc.invalidateQueries({ queryKey: ["view", world] });
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  return (
    <section className="card">
      <h2>
        {calendar.name} {calendar.isStandard && <small className="muted">standard</small>}
      </h2>
      <textarea
        aria-label={`${calendar.name} definition`}
        rows={12}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row">
        <label>
          <input type="radio" checked={mode === "keep-labels"} onChange={() => setMode("keep-labels")} /> Keep
          dates as typed
        </label>
        <label>
          <input type="radio" checked={mode === "keep-moments"} onChange={() => setMode("keep-moments")} />{" "}
          Keep the moments
        </label>
        <button onClick={() => void save()}>Save calendar</button>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
