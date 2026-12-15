/**
 * Slots and picks on an entry's page: a culture's ethos and traditions, a faith's tenets and
 * doctrines, a polity's laws, a person's traits. Each slot shows what is picked at the date
 * shown; blocks are picked from cards that say what they mean, need and conflict with.
 */
import { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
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
  "Nature and callings": "Profile",
  "Form and functions": "Profile",
  "Kind and purposes": "Profile",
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
      // The sidebar counts people by nature and places by form.
      qc.invalidateQueries({ queryKey: ["counts", world] }),
    ]);
}

/** Above this many slots (a person's fifty banks), empty ones fold into an "Add" row. */
const FOLD_EMPTY_ABOVE = 12;

/** A block as a small card: name, meaning, what it needs and what it conflicts with. */
export function BlockCard({
  b,
  children,
  badge,
}: {
  b: LibraryBlock | PickView["block"];
  children?: React.ReactNode;
  badge?: string | null;
}) {
  return (
    <div className="block-card" data-testid="block-card">
      <strong>{b.name}</strong>
      {b.kind && <small className="muted"> · {b.kind}</small>}
      {badge && <small className="badge"> {badge}</small>}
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
  const [adding, setAdding] = useState<string | null>(null);
  const t = cursor.ok ? cursor.t : undefined;
  const fold = blocks.groups.reduce((n, g) => n + g.slots.length, 0) > FOLD_EMPTY_ABOVE;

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
      {blocks.groups.map((g) => {
        const filled = (s: SlotView) =>
          !fold || s.picks.length > 0 || !!s.inherited || !!s.default || s.slot.id === adding;
        const shown = g.slots.filter(filled);
        const empty = g.slots.filter((s) => !filled(s));
        return (
          <Fragment key={g.group}>
            {blocks.groups.length > 1 && !(g.slots.length === 1 && g.slots[0]?.slot.name === g.group) && (
              <h3>{g.group}</h3>
            )}
            {shown.length > 0 && (
              <dl className="layers">
                {shown.map((s) => (
                  <SlotRow
                    key={s.slot.id}
                    slot={s}
                    entryId={entryId}
                    all={allDates}
                    onNotice={setNotice}
                    held={blocks.held}
                    owners={blocks.owners}
                    startOpen={s.slot.id === adding}
                    // Only this row's own close: a pick saved late must not shut a bank opened since.
                    onClose={() => setAdding((a) => (a === s.slot.id ? null : a))}
                  />
                ))}
              </dl>
            )}
            {empty.length > 0 && (
              <p className="add-banks" data-testid={`add-${g.group}`}>
                <small className="muted">Add: </small>
                {empty.map((s) => (
                  <button
                    key={s.slot.id}
                    className="link"
                    aria-label={`Add ${s.slot.name}`}
                    title={s.slot.opensWith.length ? `For ${s.slot.opensWith.join(" or ")}` : undefined}
                    onClick={() => setAdding(s.slot.id)}
                  >
                    {s.slot.name}
                  </button>
                ))}
              </p>
            )}
          </Fragment>
        );
      })}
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
  held,
  owners,
  startOpen = false,
  onClose,
}: {
  slot: SlotView;
  entryId: string;
  all: boolean;
  onNotice: (m: string | null) => void;
  held: string[];
  owners: Record<string, string>;
  startOpen?: boolean;
  onClose?: () => void;
}) {
  const world = useWorldId();
  const refresh = useRefresh();
  const { to } = useCursor();
  const [open, setOpenState] = useState(startOpen);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    if (!v) onClose?.();
  };
  const [history, setHistory] = useState(false);
  const shown = all || history ? slot.picks : slot.picks.filter((p) => p.current);
  const past = slot.picks.length - slot.picks.filter((p) => p.current).length;
  const s = slot.slot;
  return (
    <>
      <dt>
        {s.name}
        {s.mode === "many" && s.softLimit && <small className="muted"> (up to {s.softLimit})</small>}
        {s.opensWith.length > 0 && <small className="muted"> · {s.opensWith.join(", ")}</small>}
        {s.authorOnly && (
          <small className="badge" title="A writer's note, hidden from in-world views">
            {" "}
            author only
          </small>
        )}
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
              <Link
                to={to(`/list?block=${encodeURIComponent(p.block.id)}`)}
                title={`Everyone with ${p.block.name}`}
              >
                {p.block.name}
              </Link>
              {p.level && <small className="level"> · {p.level}</small>}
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
          {slot.default && (
            <li
              className="chip inherited"
              data-testid="default"
              title={`${slot.default.meaning}\nThe default; pick something here to change it.`}
            >
              {slot.default.name} <small className="muted">default</small>
            </li>
          )}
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
            held={held}
            owners={owners}
            onPick={async (blockId, time, level) => {
              try {
                await api.addPick(world, {
                  entry: entryId,
                  block: blockId,
                  slot: s.id,
                  ...(time ? { time } : {}),
                  ...(level ? { level } : {}),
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

/**
 * Cards for every block that fits the slot, with search. Blocks suggested by what the entry
 * holds (Sunlight for the Undead) come first; options defined by an entry (a faith's ranks)
 * come last, named after it.
 */
function BlockChooser({
  slot,
  held,
  owners,
  onPick,
}: {
  slot: SlotView;
  held: string[];
  owners: Record<string, string>;
  onPick: (block: string, time: string, level: string) => void;
}) {
  const { data: lib } = useLibrary();
  const [q, setQ] = useState("");
  const [time, setTime] = useState("");
  const [level, setLevel] = useState("");
  const picked = new Set(slot.picks.filter((p) => p.current).map((p) => p.block.id));
  const suggested = (b: LibraryBlock) => b.suggestedWith.some((x) => held.includes(x));
  const cards = useMemo(() => {
    if (!lib) return [];
    const pool = new Set([slot.slot.id, ...slot.slot.from]);
    const words = q.trim().toLowerCase();
    const rank = (b: LibraryBlock) => (b.suggestedWith.some((x) => held.includes(x)) ? 0 : b.owner ? 2 : 1);
    return lib.blocks
      .filter(
        (b) =>
          pool.has(b.slot) &&
          !b.hidden &&
          (!words ||
            `${b.name} ${b.meaning} ${b.kind ?? ""} ${b.owner ? (owners[b.owner] ?? "") : ""}`
              .toLowerCase()
              .includes(words)),
      )
      .map((b, i) => ({ b, i }))
      .sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i)
      .map((x) => x.b);
  }, [lib, q, slot, held, owners]);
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
        {slot.slot.levels.length > 0 && (
          <select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">Level…</option>
            {slot.slot.levels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="block-grid">
        {cards.map((b) => (
          <BlockCard
            key={b.id}
            b={b}
            badge={suggested(b) ? "suggested" : b.owner ? `from ${owners[b.owner] ?? b.owner}` : null}
          >
            <button
              disabled={picked.has(b.id)}
              onClick={() => onPick(b.id, time, level)}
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
