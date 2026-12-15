/**
 * The block library: every slot with its blocks (traditions, tenets, doctrines, laws, traits,
 * government options), how often each is used, and a form to write, edit, hide or delete one.
 */
import { Fragment, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { type BlockInput, type LibraryBlock, api } from "../api.js";
import { BlockCard, useLibrary } from "../components/Blocks.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { useWorldId } from "../hooks.js";

export function Library() {
  const world = useWorldId();
  const qc = useQueryClient();
  const { data: lib, error } = useLibrary();
  const [q, setQ] = useState("");
  const [slotFilter, setSlotFilter] = useState("");
  /** Which kind of entry: person, culture, religion... */
  const [kind, setKind] = useState("");
  const [editing, setEditing] = useState<LibraryBlock | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["library", world] }),
      qc.invalidateQueries({ queryKey: ["view", world] }),
    ]);
  const groups = useMemo(() => {
    if (!lib) return [];
    const words = q.trim().toLowerCase();
    return lib.slots
      .filter((s) => !slotFilter || s.id === slotFilter)
      .filter((s) => !kind || s.appliesTo.includes(kind))
      .map((s) => ({
        slot: s,
        blocks: lib.blocks.filter(
          (b) => b.slot === s.id && (!words || `${b.name} ${b.meaning}`.toLowerCase().includes(words)),
        ),
      }))
      .filter((g) => g.blocks.length);
  }, [lib, q, slotFilter, kind]);
  const blockName = (id: string) => lib?.blocks.find((b) => b.id === id)?.name ?? id;

  if (error) return <p className="error">{error.message}</p>;
  if (!lib) return <p>Loading…</p>;
  return (
    <article className="library">
      <h1>Block library</h1>
      <p className="muted">
        Traditions, tenets, doctrines, laws, government options, and every bank of a person: natures,
        callings, traits, standing, skills and more. Pick them on an entry's page; rename, hide or delete any
        of them here.
      </p>
      <div className="row">
        <input
          aria-label="Search the library"
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="For" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">For every kind of entry</option>
          {[...new Set(lib.slots.flatMap((s) => s.appliesTo))].map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select aria-label="Slot" value={slotFilter} onChange={(e) => setSlotFilter(e.target.value)}>
          <option value="">Every slot</option>
          {lib.slots
            .filter((s) => !kind || s.appliesTo.includes(kind))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.group}: {s.name}
              </option>
            ))}
        </select>
        <button
          onClick={() => {
            setEditing("new");
            setNotice(null);
          }}
        >
          Write your own block
        </button>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {editing && (
        <BlockForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          defaultSlot={slotFilter || lib.slots[0]?.id || ""}
          onDone={async (m) => {
            setEditing(null);
            setNotice(m);
            await refresh();
          }}
        />
      )}
      {groups.map(({ slot, blocks }) => (
        <section key={slot.id} aria-label={slot.name}>
          <h2>
            {slot.name} <small className="muted">{slot.group}</small>
          </h2>
          {(slot.when.length > 0 || slot.levels.length > 0 || slot.authorOnly || slot.default) && (
            <p className="muted">
              {slot.when.length > 0 && <>Opens with {slot.when.map(blockName).join(" or ")}. </>}
              {slot.levels.length > 0 && <>Levels: {slot.levels.join(", ")}. </>}
              {slot.default && <>Default: {blockName(slot.default)}. </>}
              {slot.authorOnly && <>Author only, hidden from in-world views.</>}
            </p>
          )}
          <div className="block-grid">
            {blocks.map((b) => (
              <Fragment key={b.id}>
                <BlockCard b={b}>
                  <div className="muted">
                    {b.hidden && "Hidden · "}
                    {b.used ? `Used ${b.used} time${b.used > 1 ? "s" : ""}` : "Unused"}
                  </div>
                  <button className="link" onClick={() => setEditing(b)} aria-label={`Edit ${b.name}`}>
                    Edit
                  </button>
                  <button
                    className="link"
                    aria-label={`Delete ${b.name}`}
                    onClick={async () => {
                      const res = await api.deleteBlock(world, b.id);
                      setNotice(
                        `${b.name} deleted${res.removedPicks ? `, with ${res.removedPicks} picks` : ""}.`,
                      );
                      await refresh();
                    }}
                  >
                    Delete
                  </button>
                </BlockCard>
              </Fragment>
            ))}
          </div>
        </section>
      ))}
      <section aria-label="Presets">
        <h2>Presets</h2>
        <ul>
          {lib.presets.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong> <span className="muted">{p.meaning}</span>{" "}
              <small>
                {p.blocks.map((id) => lib.blocks.find((b) => b.id === id)?.name ?? id).join(", ")}
              </small>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function BlockForm({
  initial,
  defaultSlot,
  onDone,
}: {
  initial: LibraryBlock | null;
  defaultSlot: string;
  onDone: (message: string | null) => void;
}) {
  const world = useWorldId();
  const { data: lib } = useLibrary();
  const [name, setName] = useState(initial?.name ?? "");
  const [meaning, setMeaning] = useState(initial?.meaning ?? "");
  const [slot, setSlot] = useState(initial?.slot ?? defaultSlot);
  const [kind, setKind] = useState(initial?.kind ?? "");
  const [requires, setRequires] = useState(initial?.requires ?? "");
  const [conflicts, setConflicts] = useState<string[]>(initial?.incompatible ?? []);
  const [hidden, setHidden] = useState(initial?.hidden ?? false);
  const [owner, setOwner] = useState<string | null>(initial?.owner ?? null);
  const [err, setErr] = useState<string | null>(null);
  const sameSlot = lib?.blocks.filter((b) => b.slot === slot && b.id !== initial?.id) ?? [];
  return (
    <form
      className="card coverage-form"
      aria-label="Block"
      onSubmit={async (e) => {
        e.preventDefault();
        const input: BlockInput = {
          name,
          meaning,
          slot,
          ...(kind.trim() ? { kind } : {}),
          ...(requires.trim() ? { requires } : {}),
          incompatible: conflicts,
          opposite: initial?.opposite ?? null,
          rule: initial?.rule ?? null,
          hidden,
          owner,
        };
        try {
          if (initial) await api.updateBlock(world, initial.id, input);
          else await api.createBlock(world, input);
          onDone(initial ? `${name} saved.` : `${name} added to the library.`);
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <label>
        Name <input aria-label="Block name" value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        Slot{" "}
        <select aria-label="Block slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
          {lib?.slots.map((s) => (
            <option key={s.id} value={s.id}>
              {s.group}: {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="wide">
        Meaning{" "}
        <input
          aria-label="Meaning"
          placeholder="One line: what it means"
          value={meaning}
          onChange={(e) => setMeaning(e.target.value)}
        />
      </label>
      <label>
        Kind{" "}
        <input
          aria-label="Kind"
          placeholder="e.g. ritual"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        />
      </label>
      <label>
        Needs{" "}
        <input
          aria-label="Needs"
          placeholder="e.g. Lives by the sea"
          value={requires}
          onChange={(e) => setRequires(e.target.value)}
        />
      </label>
      <label>
        Conflicts with{" "}
        <select
          aria-label="Conflicts with"
          multiple
          value={conflicts}
          onChange={(e) => setConflicts([...e.target.selectedOptions].map((o) => o.value))}
        >
          {sameSlot.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        Defined by{" "}
        {owner ? (
          <>
            <strong data-testid="block-owner">{owner}</strong>{" "}
            <button type="button" className="link" onClick={() => setOwner(null)}>
              Clear
            </button>
          </>
        ) : (
          <EntryPicker
            world={world}
            label="Defined by (a faith, polity or guild; empty: the whole world)"
            onPick={(h) => setOwner(h?.id ?? null)}
          />
        )}
      </div>
      <label>
        <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Hidden
      </label>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <div className="row">
        <button type="submit">{initial ? "Save" : "Add"}</button>
        <button type="button" className="link" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
