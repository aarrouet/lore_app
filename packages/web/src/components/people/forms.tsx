/** Forms for family, partners, bonds, roles and new relatives on a person's page. */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ATTITUDES,
  ATTITUDE_LABELS,
  type Attitude,
  DEFAULT_SENTIMENTS,
  INFORMAL_LABELS,
  KNOWLEDGE,
  LEGITIMACY,
  PARENT_KINDS,
  PARENT_KIND_LABELS,
  PARTNER_ARRANGEMENTS,
  PARTNER_END_REASONS,
  PARTNER_FORMS,
  PARTNER_FORM_LABELS,
  ROLE_KINDS,
  SEPARATIONS,
} from "@lore/core";
import {
  type BondInput,
  type BondPhaseInput,
  type Copyable,
  type ParentageInput,
  type PartnershipInput,
  type RoleInput,
  api,
} from "../../api.js";
import { useWorld, useWorldId } from "../../hooks.js";
import { EntryPicker } from "../EntryPicker.js";

/** Refetch every page view after a change. */
export function useRefresh() {
  const world = useWorldId();
  const qc = useQueryClient();
  return async () => {
    await qc.invalidateQueries({ queryKey: ["view", world] });
    await qc.invalidateQueries({ queryKey: ["world", world] });
  };
}

function useSubmit(onDone: () => void) {
  const refresh = useRefresh();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      await refresh();
      onDone();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { err, busy, run };
}

const blankToUndef = (s: string | undefined) => (s?.trim() ? s.trim() : undefined);

function AttitudeSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Attitude | null | undefined;
  onChange: (v: Attitude | undefined) => void;
}) {
  return (
    <label>
      {label}{" "}
      <select
        aria-label={label}
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? undefined : (Number(e.target.value) as Attitude))}
      >
        <option value="">not set</option>
        {ATTITUDES.map((a) => (
          <option key={a} value={a}>
            {ATTITUDE_LABELS[a]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Actions({
  busy,
  err,
  onCancel,
  label = "Save",
}: {
  busy: boolean;
  err: string | null;
  onCancel: () => void;
  label?: string;
}) {
  return (
    <>
      <div className="row">
        <button type="submit" disabled={busy}>
          {label}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </>
  );
}

/** Rows of phases: each has a "from" date and a value. */
function PhaseRows<T>({
  legend,
  rows,
  empty,
  onChange,
  render,
}: {
  legend: string;
  rows: (T & { from?: string })[];
  empty: T & { from?: string };
  onChange: (rows: (T & { from?: string })[]) => void;
  render: (row: T & { from?: string }, update: (r: T & { from?: string }) => void) => React.ReactNode;
}) {
  const update = (i: number) => (r: T & { from?: string }) => onChange(rows.map((x, j) => (j === i ? r : x)));
  return (
    <fieldset>
      <legend>{legend}</legend>
      {rows.map((row, i) => (
        <div className="row" key={i}>
          <input
            aria-label={`${legend} from`}
            placeholder={i === 0 ? "from the start" : "from, e.g. 1205"}
            value={row.from ?? ""}
            onChange={(e) => update(i)({ ...row, from: e.target.value })}
          />
          {render(row, update(i))}
          <button
            type="button"
            aria-label={`Remove ${legend} phase`}
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { ...empty }])}>
        Add a phase
      </button>
    </fieldset>
  );
}

/* ------------------------------ parentage ------------------------------ */

/**
 * Add or edit a parent link. `side` is the page it is opened from: on a child's page you pick a
 * parent, on a parent's page you pick a child.
 */
export function ParentageForm({
  personId,
  side,
  id,
  initial,
  onDone,
}: {
  personId: string;
  side: "parent" | "child";
  id?: string;
  initial?: ParentageInput;
  onDone: () => void;
}) {
  const world = useWorldId();
  const [p, setP] = useState<ParentageInput>(
    initial ??
      (side === "parent"
        ? { child: personId, kind: "biological" }
        : { child: "", parent: personId, kind: "biological" }),
  );
  const [unknown, setUnknown] = useState(false);
  const [unknownLabel, setUnknownLabel] = useState("Unknown father");
  const [unknownGender, setUnknownGender] = useState("Male");
  const { err, busy, run } = useSubmit(onDone);
  const set = (patch: Partial<ParentageInput>) => setP({ ...p, ...patch });
  const timed = p.kind !== "biological" && p.kind !== "created";

  return (
    <form
      className="card person-form"
      aria-label={id ? "Edit parent link" : side === "parent" ? "Add a parent" : "Add a child"}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          let input: ParentageInput = {
            ...p,
            note: blankToUndef(p.note),
            time: timed ? blankToUndef(p.time) : undefined,
            legitimacy: (p.legitimacy ?? []).map((l) => ({ ...l, from: blankToUndef(l.from) })),
          };
          if (unknown && side === "parent" && !id) {
            const { id: uid } = await api.addUnnamedParent(world, unknownLabel, unknownGender);
            input = { ...input, parent: undefined, unnamed: uid };
          }
          if (side === "parent" && !unknown && !input.parent && !input.unnamed)
            throw new Error("Pick the parent from the list that appears as you type.");
          if (side === "child" && !input.child)
            throw new Error("Pick the child from the list that appears as you type.");
          if (id) await api.updateParentage(world, id, input);
          else await api.addParentage(world, input);
        });
      }}
    >
      {!id && side === "parent" && (
        <>
          <label>
            <input type="checkbox" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} /> Nobody
            knows who (an unnamed parent)
          </label>
          {unknown ? (
            <div className="row">
              <label>
                Called{" "}
                <input
                  aria-label="Unnamed parent"
                  value={unknownLabel}
                  onChange={(e) => setUnknownLabel(e.target.value)}
                />
              </label>
              <label>
                Gender{" "}
                <select
                  aria-label="Unnamed parent gender"
                  value={unknownGender}
                  onChange={(e) => setUnknownGender(e.target.value)}
                >
                  {["Male", "Female", "Neutral", "Other", "Unknown"].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <EntryPicker
              world={world}
              label="Parent"
              value={p.parent ?? null}
              onPick={(h) => set({ parent: h?.id })}
            />
          )}
        </>
      )}
      {!id && side === "child" && (
        <EntryPicker
          world={world}
          label="Child"
          value={p.child || null}
          onPick={(h) => set({ child: h?.id ?? "" })}
        />
      )}
      <div className="row">
        <label>
          Kind{" "}
          <select
            aria-label="Parent kind"
            value={p.kind}
            onChange={(e) => set({ kind: e.target.value as ParentageInput["kind"] })}
          >
            {PARENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {PARENT_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Known as{" "}
          <select
            aria-label="Knowledge"
            value={p.knowledge ?? "known"}
            onChange={(e) => set({ knowledge: e.target.value as ParentageInput["knowledge"] })}
          >
            {KNOWLEDGE.map((k) => (
              <option key={k} value={k}>
                {k === "known"
                  ? "known (true and public)"
                  : k === "secret"
                    ? "secret (true, hidden)"
                    : k === "believed"
                      ? "believed (false)"
                      : "rumoured"}
              </option>
            ))}
          </select>
        </label>
        {timed && (
          <label>
            When{" "}
            <input
              aria-label="Parent link time"
              placeholder="e.g. 1201..1215"
              value={p.time ?? ""}
              onChange={(e) => set({ time: e.target.value })}
            />
          </label>
        )}
      </div>
      <PhaseRows
        legend="Legitimacy"
        rows={p.legitimacy ?? []}
        empty={{ value: "illegitimate" as const }}
        onChange={(rows) => set({ legitimacy: rows })}
        render={(row, update) => (
          <select
            aria-label="Legitimacy"
            value={row.value}
            onChange={(e) => update({ ...row, value: e.target.value as typeof row.value })}
          >
            {LEGITIMACY.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        )}
      />
      <fieldset>
        <legend>Separation (optional)</legend>
        <div className="row">
          <select
            aria-label="Separation"
            value={p.separation?.kind ?? ""}
            onChange={(e) =>
              set({ separation: e.target.value ? { ...(p.separation ?? {}), kind: e.target.value } : null })
            }
          >
            <option value="">none</option>
            {SEPARATIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {p.separation && (
            <input
              aria-label="Separation date"
              placeholder="when, e.g. 1191"
              value={p.separation.date ?? ""}
              onChange={(e) => set({ separation: { ...p.separation!, date: blankToUndef(e.target.value) } })}
            />
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>Attitude for this link only (optional)</legend>
        <div className="row">
          <AttitudeSelect
            label="Child toward parent"
            value={p.override?.fromA}
            onChange={(v) => set({ override: { ...p.override, fromA: v } })}
          />
          <AttitudeSelect
            label="Parent toward child"
            value={p.override?.fromB}
            onChange={(v) => set({ override: { ...p.override, fromB: v } })}
          />
        </div>
      </fieldset>
      <label>
        Note{" "}
        <input
          aria-label="Parent note"
          value={p.note ?? ""}
          onChange={(e) => set({ note: e.target.value })}
        />
      </label>
      <Actions busy={busy} err={err} onCancel={onDone} />
    </form>
  );
}

/* ------------------------------ partners ------------------------------ */

export function PartnershipForm({
  personId,
  id,
  initial,
  onDone,
}: {
  personId: string;
  id?: string;
  initial?: PartnershipInput;
  onDone: () => void;
}) {
  const world = useWorldId();
  const [p, setP] = useState<PartnershipInput>(
    initial ?? { a: personId, b: "", forms: [{ value: "married" }] },
  );
  const { err, busy, run } = useSubmit(onDone);
  const set = (patch: Partial<PartnershipInput>) => setP({ ...p, ...patch });
  const me = p.a === personId ? "a" : "b";
  const them = me === "a" ? "b" : "a";
  return (
    <form
      className="card person-form"
      aria-label={id ? "Edit partner" : "Add a partner"}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (!p.a || !p.b) throw new Error("Pick the partner from the list that appears as you type.");
          const input: PartnershipInput = {
            ...p,
            note: blankToUndef(p.note),
            time: blankToUndef(p.time),
            forms: p.forms.map((f) => ({ ...f, from: blankToUndef(f.from) })),
          };
          if (id) await api.updatePartnership(world, id, input);
          else await api.addPartnership(world, input);
        });
      }}
    >
      {!id && (
        <EntryPicker
          world={world}
          label="Partner"
          value={p.b || null}
          onPick={(h) => set({ b: h?.id ?? "" })}
        />
      )}
      <PhaseRows
        legend="Form"
        rows={p.forms}
        empty={{ value: "married" as const }}
        onChange={(forms) => set({ forms })}
        render={(row, update) => (
          <select
            aria-label="Partner form"
            value={row.value}
            onChange={(e) => update({ ...row, value: e.target.value as typeof row.value })}
          >
            {PARTNER_FORMS.map((f) => (
              <option key={f} value={f}>
                {PARTNER_FORM_LABELS[f]}
              </option>
            ))}
          </select>
        )}
      />
      <div className="row">
        <label>
          When{" "}
          <input
            aria-label="Partnership time"
            placeholder="e.g. 1175..1210"
            value={p.time ?? ""}
            onChange={(e) => set({ time: e.target.value })}
          />
        </label>
        <label>
          Ended by{" "}
          <select
            aria-label="End reason"
            value={p.endReason ?? ""}
            onChange={(e) => set({ endReason: e.target.value || null })}
          >
            <option value="">still together, or a death</option>
            {PARTNER_END_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Arranged as{" "}
          <select
            aria-label="Arrangement"
            value={p.arrangement ?? ""}
            onChange={(e) => set({ arrangement: e.target.value || null })}
          >
            <option value="">—</option>
            {PARTNER_ARRANGEMENTS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <label>
          Recognised by{" "}
          <select
            aria-label="Recognised by"
            value={p.recognisedBy ?? "both"}
            onChange={(e) => set({ recognisedBy: e.target.value as "both" | "a" | "b" })}
          >
            <option value="both">both</option>
            <option value={me}>only this person (a claim)</option>
            <option value={them}>only the partner (a claim)</option>
          </select>
        </label>
        <label>
          Known as{" "}
          <select
            aria-label="Partnership knowledge"
            value={p.knowledge ?? "known"}
            onChange={(e) => set({ knowledge: e.target.value as PartnershipInput["knowledge"] })}
          >
            {KNOWLEDGE.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Wedding or betrothal event{" "}
        <EntryPicker
          world={world}
          label="Wedding event"
          value={p.event ?? null}
          onPick={(h) => set({ event: h?.id ?? null })}
        />
      </label>
      <fieldset>
        <legend>Attitude for this link only (optional)</legend>
        <div className="row">
          <AttitudeSelect
            label="This person"
            value={p.override?.[me === "a" ? "fromA" : "fromB"]}
            onChange={(v) => set({ override: { ...p.override, [me === "a" ? "fromA" : "fromB"]: v } })}
          />
          <AttitudeSelect
            label="The partner"
            value={p.override?.[me === "a" ? "fromB" : "fromA"]}
            onChange={(v) => set({ override: { ...p.override, [me === "a" ? "fromB" : "fromA"]: v } })}
          />
        </div>
      </fieldset>
      <label>
        Note{" "}
        <input
          aria-label="Partnership note"
          value={p.note ?? ""}
          onChange={(e) => set({ note: e.target.value })}
        />
      </label>
      <Actions busy={busy} err={err} onCancel={onDone} />
    </form>
  );
}

/* -------------------------------- bonds -------------------------------- */

function LabelPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <select
      multiple
      aria-label={label}
      size={Math.min(6, options.length)}
      value={value}
      onChange={(e) => onChange([...e.target.selectedOptions].map((o) => o.value))}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/**
 * Edit everything between two people: the informal line, each side's attitude and sentiments
 * over time, and the periods they live together. `personId` is the page it is opened from.
 */
export function BondEditor({
  personId,
  otherName,
  initial,
  onDone,
}: {
  personId: string;
  otherName?: string;
  initial?: BondInput;
  onDone: () => void;
}) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const [b, setB] = useState<BondInput>(initial ?? { a: personId, b: "", phases: [], cohabitations: [] });
  const [newLabel, setNewLabel] = useState("");
  const [custom, setCustom] = useState<string[] | null>(null);
  const { err, busy, run } = useSubmit(onDone);
  const sentimentOptions = [
    ...DEFAULT_SENTIMENTS.flatMap((g) => g.labels),
    ...(custom ?? info?.sentimentLabels ?? []),
  ];
  const of = (layer: BondPhaseInput["layer"], dir: BondPhaseInput["dir"]) =>
    b.phases.filter((p) => p.layer === layer && p.dir === dir);
  const setLayer = (layer: BondPhaseInput["layer"], dir: BondPhaseInput["dir"], rows: BondPhaseInput[]) =>
    setB({ ...b, phases: [...b.phases.filter((p) => !(p.layer === layer && p.dir === dir)), ...rows] });
  const them = otherName ?? "the other";

  const attitudeRows = (dir: "ab" | "ba", legend: string) => (
    <PhaseRows
      legend={legend}
      rows={of("attitude", dir)}
      empty={{ layer: "attitude" as const, dir, attitude: 0 as Attitude }}
      onChange={(rows) => setLayer("attitude", dir, rows)}
      render={(row, update) => (
        <AttitudeSelect
          label="Attitude"
          value={row.attitude}
          onChange={(v) => update({ ...row, attitude: v ?? null })}
        />
      )}
    />
  );
  const sentimentRows = (dir: "ab" | "ba", legend: string) => (
    <PhaseRows
      legend={legend}
      rows={of("sentiment", dir)}
      empty={{ layer: "sentiment" as const, dir, labels: [] as string[] }}
      onChange={(rows) => setLayer("sentiment", dir, rows)}
      render={(row, update) => (
        <>
          <LabelPicker
            label="Sentiments"
            options={sentimentOptions}
            value={row.labels ?? []}
            onChange={(labels) => update({ ...row, labels })}
          />
          <input
            aria-label="Sentiment note"
            placeholder="note"
            value={row.note ?? ""}
            onChange={(e) => update({ ...row, note: e.target.value })}
          />
        </>
      )}
    />
  );

  return (
    <form
      className="card person-form bond-editor"
      aria-label="Relationship"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (!b.b) throw new Error("Pick the other person from the list that appears as you type.");
          await api.saveBond(world, {
            ...b,
            note: blankToUndef(b.note),
            phases: b.phases.map((p) => ({ ...p, from: blankToUndef(p.from), note: blankToUndef(p.note) })),
            cohabitations: b.cohabitations.map((c) => ({
              ...c,
              time: blankToUndef(c.time),
              note: blankToUndef(c.note),
            })),
          });
        });
      }}
    >
      {!initial?.b && (
        <EntryPicker
          world={world}
          label="Other person"
          value={b.b || null}
          onPick={(h) => setB({ ...b, b: h?.id ?? "" })}
        />
      )}
      <PhaseRows
        legend="Informal line"
        rows={of("informal", "both")}
        empty={{
          layer: "informal" as const,
          dir: "both" as const,
          labels: ["acquaintance"],
          holder: "both" as const,
        }}
        onChange={(rows) => setLayer("informal", "both", rows)}
        render={(row, update) => (
          <>
            <LabelPicker
              label="Informal labels"
              options={INFORMAL_LABELS}
              value={row.labels ?? []}
              onChange={(labels) => update({ ...row, labels })}
            />
            <select
              aria-label="Held by"
              value={row.holder ?? "both"}
              onChange={(e) => update({ ...row, holder: e.target.value as "both" | "a" | "b" })}
            >
              <option value="both">mutual</option>
              <option value="a">only this person</option>
              <option value="b">only {them}</option>
            </select>
            <input
              aria-label="Phase note"
              placeholder="note"
              value={row.note ?? ""}
              onChange={(e) => update({ ...row, note: e.target.value })}
            />
          </>
        )}
      />
      <p className="muted">
        A phase with no label means they lost touch. Pick several labels for friends and rivals at once.
      </p>
      <div className="two-columns">
        <div>
          {attitudeRows("ab", "Attitude of this person")}
          {sentimentRows("ab", "Feelings of this person")}
        </div>
        <div>
          {attitudeRows("ba", `Attitude of ${them}`)}
          {sentimentRows("ba", `Feelings of ${them}`)}
        </div>
      </div>
      <div className="row">
        <input
          aria-label="New sentiment label"
          placeholder="a sentiment of your own"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <button
          type="button"
          onClick={async () => {
            if (!newLabel.trim()) return;
            const res = await api.setSentiments(world, [
              ...(custom ?? info?.sentimentLabels ?? []),
              newLabel,
            ]);
            setCustom(res.custom);
            setNewLabel("");
          }}
        >
          Add to this world
        </button>
      </div>
      <fieldset>
        <legend>Living together</legend>
        {b.cohabitations.map((c, i) => {
          const update = (patch: Partial<typeof c>) =>
            setB({ ...b, cohabitations: b.cohabitations.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
          return (
            <div className="row" key={i}>
              <input
                aria-label="Living together time"
                placeholder="e.g. 1201..1209"
                value={c.time ?? ""}
                onChange={(e) => update({ time: e.target.value })}
              />
              <EntryPicker
                world={world}
                label="Living together place"
                value={c.place ?? null}
                onPick={(h) => update({ place: h?.id ?? null })}
              />
              <button
                type="button"
                aria-label="Remove living together"
                onClick={() => setB({ ...b, cohabitations: b.cohabitations.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          );
        })}
        <button type="button" onClick={() => setB({ ...b, cohabitations: [...b.cohabitations, {}] })}>
          Add a period
        </button>
      </fieldset>
      <div className="row">
        <label>
          Twins{" "}
          <select
            aria-label="Twins"
            value={b.twin ?? ""}
            onChange={(e) => setB({ ...b, twin: (e.target.value || null) as BondInput["twin"] })}
          >
            <option value="">no</option>
            <option value="identical">identical</option>
            <option value="fraternal">fraternal</option>
          </select>
        </label>
        <label>
          Note{" "}
          <input
            aria-label="Relationship note"
            value={b.note ?? ""}
            onChange={(e) => setB({ ...b, note: e.target.value })}
          />
        </label>
      </div>
      <Actions busy={busy} err={err} onCancel={onDone} />
    </form>
  );
}

/* -------------------------------- roles -------------------------------- */

export function RoleForm({
  personId,
  id,
  initial,
  onDone,
}: {
  personId: string;
  id?: string;
  initial?: RoleInput;
  onDone: () => void;
}) {
  const world = useWorldId();
  const mine = !initial || initial.holder === personId;
  const [choice, setChoice] = useState(initial ? `${initial.kind}:${mine ? "out" : "in"}` : "doctor:out");
  const [other, setOther] = useState(initial ? (mine ? initial.other : initial.holder) : "");
  const [time, setTime] = useState(initial?.time ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const { err, busy, run } = useSubmit(onDone);
  const groups = [...new Set(ROLE_KINDS.map((k) => k.group))];
  return (
    <form
      className="card person-form"
      aria-label={id ? "Edit role" : "Add a role"}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (!other) throw new Error("Pick the other person from the list that appears as you type.");
          const [kind, dir] = choice.split(":") as [string, string];
          const input: RoleInput = {
            kind,
            holder: dir === "out" ? personId : other,
            other: dir === "out" ? other : personId,
            ...(time.trim() ? { time } : {}),
            ...(note.trim() ? { note } : {}),
          };
          if (id) await api.updateRole(world, id, input);
          else await api.addRole(world, input);
        });
      }}
    >
      <label>
        This person is{" "}
        <select aria-label="Role" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {ROLE_KINDS.filter((k) => k.group === g).flatMap((k) =>
                k.symmetric
                  ? [
                      <option key={`${k.id}:out`} value={`${k.id}:out`}>
                        {k.forward}
                      </option>,
                    ]
                  : [
                      <option key={`${k.id}:out`} value={`${k.id}:out`}>
                        {k.forward}
                      </option>,
                      <option key={`${k.id}:in`} value={`${k.id}:in`}>
                        {k.reverse}
                      </option>,
                    ],
              )}
            </optgroup>
          ))}
        </select>
      </label>
      {!id && (
        <EntryPicker
          world={world}
          label="Role other person"
          value={other || null}
          onPick={(h) => setOther(h?.id ?? "")}
        />
      )}
      <div className="row">
        <label>
          When{" "}
          <input
            aria-label="Role time"
            placeholder="e.g. 1195..1205"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label>
          Note <input aria-label="Role note" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <Actions busy={busy} err={err} onCancel={onDone} />
    </form>
  );
}

/* ---------------------------- new relatives ---------------------------- */

/**
 * Create a parent, child or sibling and link them in one go, copying what makes sense (house,
 * religion, nation...). Affiliations that did not exist in the new person's life are flagged.
 */
export function RelativeCreator({
  personId,
  relation,
  birthYear,
  parentLinks,
  onDone,
}: {
  personId: string;
  relation: "parent" | "child" | "sibling";
  birthYear: number | null;
  parentLinks: { id: string; label: string }[];
  onDone: () => void;
}) {
  const world = useWorldId();
  const guess =
    birthYear === null
      ? ""
      : `c.${relation === "parent" ? birthYear - 25 : relation === "child" ? birthYear + 25 : birthYear}`;
  const [title, setTitle] = useState("");
  const [gender, setGender] = useState(relation === "parent" ? "Male" : "");
  const [birth, setBirth] = useState(guess);
  const [parentKind, setParentKind] = useState<(typeof PARENT_KINDS)[number]>("biological");
  const [sibParents, setSibParents] = useState(parentLinks.map((p) => p.id));
  const [preview, setPreview] = useState<Copyable[] | null>(null);
  const [copy, setCopy] = useState<Record<string, "keep" | "clip" | "skip">>({});
  const { err, busy, run } = useSubmit(onDone);
  const check = async () => {
    const list = await api.previewRelative(world, personId, birth);
    setPreview(list);
    setCopy(
      Object.fromEntries(
        list.map((c) => [c.key, c.issue === "none" ? "skip" : c.issue === "partial" ? "clip" : "keep"]),
      ),
    );
  };
  return (
    <form
      className="card person-form"
      aria-label={`New ${relation}`}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api.createRelative(world, personId, {
            relation,
            title,
            birth,
            ...(gender ? { gender } : {}),
            parentKind,
            ...(relation === "sibling" ? { siblingParents: sibParents } : {}),
            copy: Object.entries(copy)
              .filter(([, mode]) => mode !== "skip")
              .map(([key, mode]) => ({ key, mode: mode as "keep" | "clip" })),
          });
        });
      }}
    >
      <div className="row">
        <label>
          Name{" "}
          <input
            aria-label="New relative name"
            value={title}
            required
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Gender{" "}
          <select aria-label="New relative gender" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">—</option>
            {["Male", "Female", "Neutral", "Other", "Unknown"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label>
          Born{" "}
          <input
            aria-label="New relative birth"
            value={birth}
            required
            placeholder="e.g. c.1155"
            onChange={(e) => {
              setBirth(e.target.value);
              setPreview(null);
            }}
          />
        </label>
        {relation !== "sibling" && (
          <label>
            Kind{" "}
            <select
              aria-label="New relative kind"
              value={parentKind}
              onChange={(e) => setParentKind(e.target.value as typeof parentKind)}
            >
              {PARENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PARENT_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {relation === "sibling" && parentLinks.length > 0 && (
        <fieldset>
          <legend>Parents in common</legend>
          {parentLinks.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={sibParents.includes(p.id)}
                onChange={(e) =>
                  setSibParents(
                    e.target.checked ? [...sibParents, p.id] : sibParents.filter((x) => x !== p.id),
                  )
                }
              />{" "}
              {p.label}
            </label>
          ))}
          <p className="muted">
            Untick a parent for a half-sibling. With none ticked they share an unnamed parent.
          </p>
        </fieldset>
      )}
      <fieldset>
        <legend>Copy from this person</legend>
        {!preview ? (
          <button
            type="button"
            disabled={!birth.trim()}
            onClick={() => void check().catch(() => setPreview([]))}
          >
            Check what can be copied
          </button>
        ) : preview.length === 0 ? (
          <p className="muted">Nothing to copy (no house, religion, nation or home on this page).</p>
        ) : (
          <ul className="copy-list">
            {preview.map((c) => (
              <li key={c.key}>
                <select
                  aria-label={`Copy ${c.label}`}
                  value={copy[c.key]}
                  onChange={(e) => setCopy({ ...copy, [c.key]: e.target.value as "keep" })}
                >
                  <option value="skip">skip</option>
                  <option value="keep">copy</option>
                  {c.key.startsWith("rel:") && <option value="clip">copy for the years that overlap</option>}
                </select>{" "}
                {c.label}
                {c.issue && (
                  <span className="warning">
                    {" "}
                    {c.issue === "none"
                      ? "did not exist during this life"
                      : "only existed during part of this life"}
                    {c.targetTime && ` (${c.targetTime})`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <Actions busy={busy} err={err} onCancel={onDone} label={`Create the ${relation}`} />
    </form>
  );
}
