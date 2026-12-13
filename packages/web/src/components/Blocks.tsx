/**
 * Slots and picks on an entry's page: a culture's ethos and traditions, a faith's tenets and
 * doctrines, a polity's laws, a person's traits. Each slot shows what is picked at the date
 * shown; blocks are picked from cards that say what they mean, need and conflict with.
 */
import { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  type BlocksView,
  type EntryView,
  type LibraryBlock,
  type PickView,
  type SlotView,
  api,
} from "../api.js";
import { useCursor, useWorldId } from "../hooks.js";
import { EntryPicker } from "./EntryPicker.js";

const TITLES: Record<string, string> = {
  Pillars: "Culture",
  Tenets: "Beliefs",
  Traits: "Traits",
  Laws: "Laws",
  Government: "Government",
};

export function useLibrary() {
  const world = useWorldId();
  return useQuery({ queryKey: ["library", world], queryFn: () => api.library(world) });
}

function useRefresh() {
  const world = useWorldId();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["view", world] }),
      qc.invalidateQueries({ queryKey: ["library", world] }),
    ]);
}

/** A block as a small card: name, meaning, what it needs and what it conflicts with. */
export function BlockCard({
  b,
  children,
}: {
  b: LibraryBlock | PickView["block"];
  children?: React.ReactNode;
}) {
  return (
    <div className="block-card" data-testid="block-card">
      <strong>{b.name}</strong>
      {b.kind && <small className="muted"> · {b.kind}</small>}
      {b.meaning && <div className="muted">{b.meaning}</div>}
      {b.requires && <div className="block-needs">Needs: {b.requires}</div>}
      {b.conflicts.length > 0 && (
        <div className="block-conflicts">Conflicts with: {b.conflicts.join(", ")}</div>
      )}
      {children}
    </div>
  );
}

export function BlocksSection({ view }: { view: EntryView }) {
  const b = view.blocks;
  if (!b) return null;
  const title = TITLES[b.groups[0]?.group ?? ""] ?? b.groups[0]?.group ?? "Traits";
  return <Blocks blocks={b} title={title} entryId={view.entry.id} />;
}

function Blocks({ blocks, title, entryId }: { blocks: BlocksView; title: string; entryId: string }) {
  const world = useWorldId();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const { cursor, allDates, to } = useCursor();
  const [notice, setNotice] = useState<string | null>(null);
  const [preset, setPreset] = useState("");
  const [tool, setTool] = useState<"copy" | "compare" | null>(null);
  const t = cursor.ok ? cursor.t : undefined;

  return (
    <section aria-label={title} className="blocks">
      <h2>{title}</h2>
      {blocks.issues.length > 0 && (
        <ul className="warnings" aria-label="Block warnings">
          {blocks.issues.map((i, n) => (
            <li key={n} className="warning" data-testid={`block-issue-${i.code}`}>
              {i.message}
            </li>
          ))}
        </ul>
      )}
      {blocks.groups.map((g) => (
        <Fragment key={g.group}>
          {blocks.groups.length > 1 && !(g.slots.length === 1 && g.slots[0]?.slot.name === g.group) && (
            <h3>{g.group}</h3>
          )}
          <dl className="layers">
            {g.slots.map((s) => (
              <SlotRow key={s.slot.id} slot={s} entryId={entryId} all={allDates} onNotice={setNotice} />
            ))}
          </dl>
        </Fragment>
      ))}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="row block-tools">
        {blocks.presets.length > 0 && (
          <>
            <select aria-label="Preset" value={preset} onChange={(e) => setPreset(e.target.value)}>
              <option value="">Fill from a preset…</option>
              {blocks.presets.map((p) => (
                <option key={p.id} value={p.id} title={p.meaning}>
                  {p.name}: {p.blocks.join(", ")}
                </option>
              ))}
            </select>
            <button
              disabled={!preset}
              onClick={async () => {
                const res = await api.applyPreset(world, entryId, preset);
                setNotice(`Preset applied: ${res.ids.length} picks added.`);
                setPreset("");
                await refresh();
              }}
            >
              Apply
            </button>
          </>
        )}
        <button className="link" onClick={() => setTool(tool === "copy" ? null : "copy")}>
          Copy from…
        </button>
        <button className="link" onClick={() => setTool(tool === "compare" ? null : "compare")}>
          Compare with…
        </button>
      </div>
      {tool && (
        <div className="row">
          <EntryPicker
            world={world}
            label={tool === "copy" ? "Copy picks from" : "Compare with"}
            onPick={async (h) => {
              if (!h) return;
              if (tool === "compare") {
                void navigate(to(`/compare?a=${encodeURIComponent(entryId)}&b=${encodeURIComponent(h.id)}`));
                return;
              }
              try {
                const res = await api.copyPicks(world, entryId, h.id, t);
                setNotice(`Copied ${res.ids.length} picks from ${h.title}. Change what differs.`);
                setTool(null);
                await refresh();
              } catch (ex) {
                setNotice((ex as Error).message);
              }
            }}
          />
        </div>
      )}
    </section>
  );
}

function SlotRow({
  slot,
  entryId,
  all,
  onNotice,
}: {
  slot: SlotView;
  entryId: string;
  all: boolean;
  onNotice: (m: string | null) => void;
}) {
  const world = useWorldId();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const shown = all || history ? slot.picks : slot.picks.filter((p) => p.current);
  const past = slot.picks.length - slot.picks.filter((p) => p.current).length;
  const s = slot.slot;
  return (
    <>
      <dt>
        {s.name}
        {s.mode === "many" && s.softLimit && <small className="muted"> (up to {s.softLimit})</small>}
      </dt>
      <dd data-testid={`slot-${s.id}`}>
        <ul className="chips">
          {shown.map((p) => (
            <li
              key={p.id}
              className={`chip ${p.current ? "current" : "past"} ${p.unmet ? "unmet" : ""}`}
              title={[p.block.meaning, p.block.requires ? `Needs: ${p.block.requires}` : ""]
                .filter(Boolean)
                .join("\n")}
            >
              {p.block.name}
              {p.unmet && <span className="warning"> (needs: {p.block.requires})</span>}
              {p.time && <small className="muted"> {p.time}</small>}
              {p.note && <small className="muted"> {p.note}</small>}{" "}
              <button
                className="link"
                aria-label={`Remove ${p.block.name}`}
                onClick={async () => {
                  await api.deletePick(world, p.id);
                  onNotice(`${p.block.name} removed.`);
                  await refresh();
                }}
              >
                ×
              </button>
            </li>
          ))}
          {slot.inherited &&
            !shown.some((p) => p.current) &&
            slot.inherited.blocks.map((b) => (
              <li
                key={`inherited-${b.id}`}
                className="chip inherited"
                data-testid="inherited"
                title={`${b.meaning}\nFrom ${slot.inherited!.from.name}; pick something here to change it.`}
              >
                {b.name} <small className="muted">from {slot.inherited!.from.name}</small>
              </li>
            ))}
          <li>
            <button className="link" aria-label={`Pick ${s.name}`} onClick={() => setOpen(!open)}>
              {open ? "Close" : "+ Pick"}
            </button>
            {!all && past > 0 && (
              <button className="link" onClick={() => setHistory(!history)}>
                {history ? "only now" : `every date (${slot.picks.length})`}
              </button>
            )}
          </li>
        </ul>
        {open && (
          <BlockChooser
            slot={slot}
            onPick={async (blockId, time) => {
              try {
                await api.addPick(world, {
                  entry: entryId,
                  block: blockId,
                  slot: s.id,
                  ...(time ? { time } : {}),
                });
                setOpen(false);
                onNotice(null);
                await refresh();
              } catch (ex) {
                onNotice((ex as Error).message);
              }
            }}
          />
        )}
      </dd>
    </>
  );
}

/** Cards for every block that fits the slot, with search. */
function BlockChooser({ slot, onPick }: { slot: SlotView; onPick: (block: string, time: string) => void }) {
  const { data: lib } = useLibrary();
  const [q, setQ] = useState("");
  const [time, setTime] = useState("");
  const picked = new Set(slot.picks.filter((p) => p.current).map((p) => p.block.id));
  const cards = useMemo(() => {
    if (!lib) return [];
    const pool = new Set([slot.slot.id, ...slot.slot.from]);
    const words = q.trim().toLowerCase();
    return lib.blocks.filter(
      (b) =>
        pool.has(b.slot) &&
        !b.hidden &&
        (!words || `${b.name} ${b.meaning} ${b.kind ?? ""}`.toLowerCase().includes(words)),
    );
  }, [lib, q, slot]);
  return (
    <div className="block-chooser card" aria-label={`Blocks for ${slot.slot.name}`}>
      <div className="row">
        <input
          aria-label="Search blocks"
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <input
          aria-label="When, pick"
          placeholder="When, e.g. ..1310 (empty: always)"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </div>
      <div className="block-grid">
        {cards.map((b) => (
          <BlockCard key={b.id} b={b}>
            <button
              disabled={picked.has(b.id)}
              onClick={() => onPick(b.id, time)}
              aria-label={`Pick ${b.name}`}
            >
              {picked.has(b.id) ? "Picked" : "Pick"}
            </button>
          </BlockCard>
        ))}
        {cards.length === 0 && <p className="muted">No block matches. Write your own in the library.</p>}
      </div>
    </div>
  );
}
