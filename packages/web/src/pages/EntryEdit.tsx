/** Create or edit an entry. Dates are typed as text, e.g. "1519..1556", "44 BC" or "julian:1453-05-29". */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  type FieldDef,
  type FieldValue,
  IMPORTANCE_DEFAULT,
  IMPORTANCE_LEVELS,
  LEGACY_TYPES,
  STATUSES,
  fieldsForType,
  needsStartDate,
  openFields,
} from "@lore/core";
import { type EntryState, api } from "../api.js";
import { Editor } from "../components/Editor.js";
import { useLibrary } from "../components/Blocks.js";
import { EntryPicker } from "../components/EntryPicker.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { isA, joinRange, splitRange, typeTree } from "../time.js";

const blank = (type: string): EntryState => ({
  type,
  title: "",
  summary: "",
  body: null,
  importance: IMPORTANCE_DEFAULT,
  status: "canon",
  tags: [],
  time: "",
  startKind: "date",
  endKind: "still",
  aliases: [],
  fields: [],
  parents: [],
  location: null,
  parentEvent: null,
});

export function EntryEdit() {
  const world = useWorldId();
  const id = useParams().id;
  const [params] = useSearchParams();
  const { data: info } = useWorld();
  const { data: saved, error: loadError } = useQuery({
    queryKey: ["entry", world, id],
    queryFn: () => api.entry(world, id!),
    enabled: !!id,
    // Always start editing from what is stored now.
    staleTime: 0,
  });
  if (loadError) return <p className="error">{loadError.message}</p>;
  if (!info || (id && !saved)) return <p>Loading…</p>;
  if (!saved) {
    // Old type ids still work in links: ?type=city opens a Place of the Settlement form.
    const asked = params.get("type") ?? "note";
    const legacy = info.types.some((t) => t.id === asked) ? undefined : LEGACY_TYPES[asked];
    return (
      <EntryForm
        key="new"
        initial={blank(legacy?.type ?? asked)}
        initialKind={params.get("kind") ?? legacy?.blocks[0] ?? ""}
      />
    );
  }
  const { id: savedId, held, ...initial } = saved;
  return <EntryForm key={savedId} id={savedId} initial={initial} held={held} />;
}

function EntryForm({
  id,
  initial,
  held = [],
  initialKind = "",
}: {
  id?: string;
  initial: EntryState;
  held?: string[];
  initialKind?: string;
}) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const { data: library } = useLibrary();
  /** A new person's nature or a new place's form ("" keeps the bank's default). */
  const [kind, setKind] = useState(initialKind);
  const { to } = useCursor();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [state, setState] = useState<EntryState>(initial);
  const [tagText, setTagText] = useState(initial.tags.join(", "));
  // Start and end are edited as two boxes and joined into range text on save.
  const [startText, setStartText] = useState(splitRange(initial.time).start);
  const [endText, setEndText] = useState(splitRange(initial.time).end);
  const [startKind, setStartKind] = useState(initial.startKind ?? "date");
  const [endKind, setEndKind] = useState(
    initial.endKind ?? (splitRange(initial.time).end ? "date" : "still"),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // A nature or calling's own fields (Turned by, Faith served) show once it is picked on the page.
  const fieldDefs = useMemo(() => {
    if (!info) return [];
    const all = fieldsForType(state.type, info.types, info.fields);
    const open = new Set(openFields(all, new Set(held)).map((d) => d.key));
    return all.filter((d) => open.has(d.key) || initial.fields.some((f) => f.field === d.key));
  }, [info, state.type, held, initial.fields]);
  const closedFields = useMemo(
    () => (info ? fieldsForType(state.type, info.types, info.fields).length - fieldDefs.length : 0),
    [info, state.type, fieldDefs],
  );
  if (!info) return null;
  const set = <K extends keyof EntryState>(k: K, v: EntryState[K]) => setState({ ...state, [k]: v });
  const isPlace = isA(info.types, state.type, "place");
  /** Religion families, religions and faiths nest like places: a faith in its religion. */
  const isFaith = isA(info.types, state.type, "religion");
  /** Groups nest too: a chapter in its order, a cadet branch in its house. */
  const isGroup = isA(info.types, state.type, "group");
  const isEvent = isA(info.types, state.type, "event");
  const dated = needsStartDate(state.type, info.types);
  const isPerson = info.types.find((t) => t.id === state.type)?.family === "person";
  // New people choose a nature, places a form, groups and events a kind, from the block library.
  const kindSlot = id
    ? undefined
    : library?.slots.find(
        (s) =>
          s.id ===
          (isPerson
            ? "nature"
            : isPlace
              ? "form"
              : isGroup && !isFaith
                ? "group-kind"
                : isEvent
                  ? "event-kind"
                  : ""),
      );
  const kinds = kindSlot ? library!.blocks.filter((b) => b.slot === kindSlot.id) : [];
  const kindDefault = kinds.find((b) => b.id === kindSlot?.default);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const tags = tagText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const clean = <T extends { time?: string }>(rows: T[]) =>
      rows.map((r) => (r.time?.trim() ? r : { ...r, time: undefined }));
    const body: EntryState = {
      ...state,
      time: joinRange(
        startKind === "beginning" ? "" : startText,
        endKind === "still" || endKind === "unknown" ? "" : endText,
        isEvent,
      ),
      startKind,
      endKind: isEvent ? "date" : endKind,
      tags,
      aliases: clean(state.aliases.filter((a) => a.name.trim())),
      fields: clean(
        state.fields.filter((f) => f.value !== "" && !(typeof f.value === "object" && !f.value.entry)),
      ),
      parents: clean(state.parents.filter((p) => p.parent)),
      location: isEvent ? state.location : null,
      parentEvent: isEvent ? state.parentEvent : null,
    };
    if (!isPlace && !isGroup) body.parents = [];
    try {
      const savedId = id
        ? (await api.updateEntry(world, id, body)).id
        : (
            await api.createEntry(world, {
              ...body,
              ...(kinds.some((b) => b.id === kind) ? { kind } : {}),
            })
          ).id;
      await qc.invalidateQueries({ queryKey: ["view", world] });
      await qc.invalidateQueries({ queryKey: ["entry", world] });
      await qc.invalidateQueries({ queryKey: ["world", world] });
      await qc.invalidateQueries({ queryKey: ["counts", world] });
      await qc.invalidateQueries({ queryKey: ["entries", world] });
      void navigate(to(`/e/${savedId}`));
    } catch (ex) {
      setError((ex as Error).message);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!id) return;
    await api.deleteEntry(world, id);
    await qc.invalidateQueries({ queryKey: ["world", world] });
    await qc.invalidateQueries({ queryKey: ["counts", world] });
    await qc.invalidateQueries({ queryKey: ["entries", world] });
    void navigate(to("/list"));
  };

  return (
    <form className="edit" onSubmit={save}>
      <h1>{id ? `Edit ${initial.title}` : "New entry"}</h1>
      <div className="row">
        <label>
          Title <input value={state.title} onChange={(e) => set("title", e.target.value)} required />
        </label>
        <label>
          Type{" "}
          <select value={state.type} onChange={(e) => set("type", e.target.value)}>
            {typeTree(info.types).map(({ type, depth }) => (
              <option key={type.id} value={type.id}>
                {"  ".repeat(depth)}
                {type.name}
              </option>
            ))}
          </select>
        </label>
        {kindSlot && kinds.length > 0 && (
          <label>
            {kindSlot.name}{" "}
            <select
              value={kinds.some((b) => b.id === kind) ? kind : ""}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">{kindDefault ? `${kindDefault.name} (default)` : "—"}</option>
              {kinds
                .filter((b) => b.id !== kindDefault?.id)
                .map((b) => (
                  <option key={b.id} value={b.id} title={b.meaning}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Status{" "}
          <select value={state.status} onChange={(e) => set("status", e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Importance{" "}
          <select value={state.importance} onChange={(e) => set("importance", Number(e.target.value))}>
            {IMPORTANCE_LEVELS.map((l) => (
              <option key={l.value} value={l.value} title={l.meaning}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="dates">
        <legend>{isEvent ? "When it happened" : "When it exists"}</legend>
        {!isEvent && (
          <label>
            <input
              type="checkbox"
              checked={startKind === "beginning"}
              onChange={(e) => setStartKind(e.target.checked ? "beginning" : "date")}
            />{" "}
            Since the beginning
          </label>
        )}
        <label>
          {isEvent ? "Date or start" : isPerson ? "Birth" : "Start"}{" "}
          <input
            aria-label="Start"
            value={startKind === "beginning" ? "" : startText}
            disabled={startKind === "beginning"}
            required={dated && startKind !== "beginning"}
            onChange={(e) => setStartText(e.target.value)}
            placeholder={
              startKind === "beginning" ? "before any date" : "e.g. 1574, 44 BC, c.1440, julian:1453-05-29"
            }
          />
        </label>
        {!isEvent && (
          <label>
            {isPerson ? "Death" : "End"}{" "}
            <select
              aria-label="End kind"
              value={endKind}
              onChange={(e) => setEndKind(e.target.value as typeof endKind)}
            >
              <option value="still">{isPerson ? "still alive" : "still existing"}</option>
              <option value="date">on a date</option>
              <option value="before">no later than</option>
              <option value="unknown">unknown</option>
            </select>
          </label>
        )}
        {(isEvent || endKind === "date" || endKind === "before") && (
          <label>
            {isEvent ? "End" : "Date"}{" "}
            <input
              aria-label="End"
              value={endText}
              onChange={(e) => setEndText(e.target.value)}
              placeholder={isEvent ? "empty for a single date" : "e.g. 1610"}
            />
          </label>
        )}
        {startKind === "beginning" && isPerson && (
          <p className="notice">Unusual for a person: fine for a deity or an immortal.</p>
        )}
        {!dated && (
          <p className="muted">Notes and story arcs sit outside the world's history and need no dates.</p>
        )}
      </fieldset>
      <label>
        Summary <textarea rows={2} value={state.summary} onChange={(e) => set("summary", e.target.value)} />
      </label>
      <label>
        Tags{" "}
        <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="comma, separated" />
      </label>

      <fieldset>
        <legend>Body</legend>
        <p className="muted">Type @ to link another entry.</p>
        <Editor world={world} value={state.body} onChange={(doc) => set("body", doc)} />
      </fieldset>

      {fieldDefs.length > 0 && (
        <fieldset>
          <legend>Facts</legend>
          {closedFields > 0 && (
            <p className="muted" data-testid="closed-fields">
              {closedFields} more facts open with a nature or calling: pick one on the page.
            </p>
          )}
          {fieldDefs.map((def) => (
            <FieldRows
              key={`${def.type}.${def.key}`}
              world={world}
              def={def}
              rows={state.fields.filter((f) => f.field === def.key)}
              onChange={(rows) =>
                set("fields", [...state.fields.filter((f) => f.field !== def.key), ...rows])
              }
            />
          ))}
        </fieldset>
      )}

      <Rows
        legend="Other names"
        rows={state.aliases}
        empty={{ name: "" }}
        onChange={(rows) => set("aliases", rows)}
        render={(row, update) => (
          <input
            aria-label="Other name"
            value={row.name}
            onChange={(e) => update({ ...row, name: e.target.value })}
          />
        )}
      />

      {(isPlace || isGroup) && (
        <Rows
          legend={isGroup ? "Part of" : "Inside"}
          rows={state.parents}
          empty={{ parent: "" }}
          onChange={(rows) => set("parents", rows)}
          render={(row, update) => (
            <EntryPicker
              world={world}
              label={isFaith ? "Parent religion" : isGroup ? "Parent group" : "Parent place"}
              value={row.parent}
              onPick={(h) => update({ ...row, parent: h?.id ?? "" })}
            />
          )}
        />
      )}

      {isEvent && (
        <fieldset>
          <legend>Event</legend>
          <label>
            Where{" "}
            <EntryPicker
              world={world}
              label="Where"
              value={state.location}
              onPick={(h) => set("location", h?.id ?? null)}
            />
          </label>
          <label>
            Part of{" "}
            <EntryPicker
              world={world}
              label="Part of"
              value={state.parentEvent}
              onPick={(h) => set("parentEvent", h?.id ?? null)}
            />
          </label>
        </fieldset>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" disabled={saving}>
          Save
        </button>
        <Link to={id ? to(`/e/${id}`) : to("")}>Cancel</Link>
        {id && <DeleteButton onConfirm={remove} />}
      </div>
    </form>
  );
}

function DeleteButton({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <span role="alert">
      Delete this entry for good?{" "}
      <button type="button" className="danger" onClick={onConfirm}>
        Yes, delete
      </button>
      <button type="button" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button type="button" className="danger" onClick={() => setAsking(true)}>
      Delete entry
    </button>
  );
}

/** A list of rows, each with an optional time range, that can be added and removed. */
function Rows<T extends { time?: string }>({
  legend,
  rows,
  empty,
  onChange,
  render,
  timed = true,
}: {
  legend: string;
  rows: T[];
  empty: T;
  onChange: (rows: T[]) => void;
  render: (row: T, update: (row: T) => void) => React.ReactNode;
  timed?: boolean;
}) {
  const update = (i: number) => (row: T) => onChange(rows.map((r, j) => (j === i ? row : r)));
  return (
    <fieldset>
      <legend>{legend}</legend>
      {rows.map((row, i) => (
        <div className="row" key={i}>
          {render(row, update(i))}
          {timed && (
            <input
              aria-label={`${legend} time`}
              placeholder="when, e.g. 330..1453"
              value={row.time ?? ""}
              onChange={(e) => update(i)({ ...row, time: e.target.value })}
            />
          )}
          <button type="button" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { ...empty }])}>
        Add
      </button>
    </fieldset>
  );
}

type FieldRow = { field: string; value: FieldValue; time?: string };

function FieldRows({
  world,
  def,
  rows,
  onChange,
}: {
  world: string;
  def: FieldDef;
  rows: FieldRow[];
  onChange: (rows: FieldRow[]) => void;
}) {
  const { data: info } = useWorld();
  const { data: library } = useLibrary();
  const qc = useQueryClient();
  const empty: FieldRow = { field: def.key, value: def.kind === "entry" ? { entry: "" } : "" };
  // An entry field links to its own kind of entry: a language, a place, a title.
  const typeName = (id: string) => info?.types.find((t) => t.id === id)?.name.toLowerCase() ?? id;
  const target = def.targets?.[0];
  const all = def.targets?.length ? def.targets.map((t) => `${typeName(t)}s`).join(" and ") : "entries";
  const create = target
    ? {
        label: `New ${typeName(target)}`,
        make: async (title: string, exact: boolean) => {
          // A new burial place is a burial ground; a new capital a settlement.
          const fits = exact ? (def.prefer ?? []) : [];
          const slotOf = (b: string) => library?.blocks.find((x) => x.id === b)?.slot;
          const kind = fits.find((b) => ["nature", "form"].includes(slotOf(b) ?? ""));
          const { id } = await api.createEntry(world, {
            type: target,
            title,
            startKind: "beginning",
            ...(kind ? { kind } : {}),
          });
          for (const b of fits.filter((x) => x !== kind && slotOf(x)))
            await api.addPick(world, { entry: id, block: b });
          await qc.invalidateQueries({ queryKey: ["counts", world] });
          return {
            id,
            type: target,
            title,
            summary: "",
            importance: IMPORTANCE_DEFAULT,
            status: "canon",
            snippet: "",
          };
        },
      }
    : undefined;
  const shown = rows.length > 0 || def.timeVarying ? rows : [empty];
  const input = (row: FieldRow, update: (r: FieldRow) => void) => {
    const label = def.label;
    if (def.kind === "entry")
      return (
        <EntryPicker
          world={world}
          label={label}
          value={typeof row.value === "object" ? row.value.entry : ""}
          onPick={(h) => update({ ...row, value: { entry: h?.id ?? "" } })}
          placeholder={
            def.targets?.length
              ? `Choose ${def.targets.length > 1 ? "from" : "a"} ${def.targets.length > 1 ? all : typeName(target!)}…`
              : undefined
          }
          {...(def.targets?.length ? { types: def.targets } : {})}
          {...(def.prefer?.length ? { prefer: def.prefer, allLabel: `Show all ${all}` } : {})}
          {...(create ? { create } : {})}
        />
      );
    if (def.kind === "choice")
      return (
        <select
          aria-label={label}
          value={String(row.value)}
          onChange={(e) => update({ ...row, value: e.target.value })}
        >
          <option value="">—</option>
          {def.options?.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    if (def.kind === "number")
      return (
        <input
          aria-label={label}
          type="number"
          value={row.value === "" ? "" : Number(row.value)}
          onChange={(e) => update({ ...row, value: e.target.value === "" ? "" : Number(e.target.value) })}
        />
      );
    return (
      <input
        aria-label={label}
        value={String(row.value)}
        onChange={(e) => update({ ...row, value: e.target.value })}
      />
    );
  };

  if (!def.timeVarying)
    return (
      <label className="field">
        {def.label} {input(shown[0] ?? empty, (r) => onChange([r]))}
      </label>
    );
  return <Rows legend={def.label} rows={shown} empty={empty} onChange={onChange} render={input} />;
}
