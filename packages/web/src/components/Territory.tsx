/**
 * Territory on an entry's page. On a place: what covers it on each layer at the date shown
 * (control, culture, religion...), its parts (zones), and the form to add a coverage. On any
 * other entry that can hold territory: the places it covers.
 */
import { Fragment, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  CERTAINTIES,
  type Certainty,
  HOLDINGS_LAYER,
  HOLDING_TENURES,
  HOLDING_TERMS,
  LEGACY_TYPES,
  type Layer,
  TERM_FAMILIES,
  termConflicts,
} from "@lore/core";
import { type CoverageInput, type CoverageView, type EntryView, type Ref, api } from "../api.js";
import { useCursor, useWorld, useWorldId } from "../hooks.js";
import { isA } from "../time.js";
import { useLibrary } from "./Blocks.js";
import { EntryPicker } from "./EntryPicker.js";

type LinkFn = (r: Ref) => React.ReactNode;

const CERTAINTY_LABELS: Record<Certainty, string> = {
  certain: "certain",
  claimed: "claimed",
  believed: "believed",
  disputed: "disputed",
};

/** "direct, 60%, in Royal Hungary, disputed" */
function details(c: CoverageView): string {
  const parts = [c.strength];
  if (c.share !== null) parts.push(`${c.share}%`);
  if (c.certainty !== "certain") parts.push(CERTAINTY_LABELS[c.certainty]);
  // A landholding's terms: "lease, own laws, free of taxes"
  parts.push(...c.terms.map((t) => t.name.charAt(0).toLowerCase() + t.name.slice(1)));
  return parts.join(", ");
}

function useRefresh() {
  const world = useWorldId();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["view", world] }),
      qc.invalidateQueries({ queryKey: ["entry", world] }),
      qc.invalidateQueries({ queryKey: ["counts", world] }),
    ]);
}

/** Group coverages by layer, keeping the order they came in. */
function byLayer(cs: CoverageView[]): [string, CoverageView[]][] {
  const groups = new Map<string, CoverageView[]>();
  for (const c of cs) groups.set(c.layerName, [...(groups.get(c.layerName) ?? []), c]);
  return [...groups];
}

export function TerritorySections({ view, link }: { view: EntryView; link: LinkFn }) {
  const { data: info } = useWorld();
  const territory = view.territory;
  if (!info) return null;
  const layers = info.layers;
  if (territory.isPlace) return <PlaceLayers view={view} link={link} layers={layers} />;
  // Any entry a layer names as a possible holder can hold territory (a group can hold land).
  const canHold = territory.holderLayers.some((id) => layers.find((l) => l.id === id)?.holderTypes.length);
  if (!canHold && territory.held.length === 0) return null;
  return <HeldTerritory view={view} link={link} layers={layers} />;
}

function Issues({ issues }: { issues: EntryView["territory"]["issues"] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="warnings" aria-label="Coverage warnings">
      {issues.map((i, n) => (
        <li key={n} className="warning" data-testid={`coverage-issue-${i.code}`}>
          {i.message}
        </li>
      ))}
    </ul>
  );
}

function CoverageActions({
  c,
  onEdit,
  onRemoved,
}: {
  c: CoverageView;
  onEdit: () => void;
  onRemoved: () => void;
}) {
  const world = useWorldId();
  return (
    <>
      {" "}
      <button className="link" onClick={onEdit} aria-label={`Edit ${c.layerName} of ${c.holder.name}`}>
        Edit
      </button>
      <button
        className="link"
        aria-label={`Remove ${c.layerName} of ${c.holder.name}`}
        onClick={async () => {
          await api.deleteCoverage(world, c.id);
          onRemoved();
        }}
      >
        ×
      </button>
    </>
  );
}

/** The "Layers" section of a place. */
function PlaceLayers({ view, link, layers }: { view: EntryView; link: LinkFn; layers: Layer[] }) {
  const refresh = useRefresh();
  const { cursor, allDates } = useCursor();
  const { here, allHere, zones, issues } = view.territory;
  const [editing, setEditing] = useState<CoverageView | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = allDates || showAll ? allHere : here;
  const dateLabel = cursor.ok ? cursor.label : "this date";
  const self = view.entry.id;

  const item = (c: CoverageView) => (
    <li key={c.id} className={c.current ? "current" : "past"} data-testid="coverage">
      {link(c.holder)} <span className="muted">({details(c)})</span>
      {c.zone && <> in {c.zone.name}</>}
      {c.time && <small className="muted"> {c.time}</small>}
      {c.inheritedFrom && <small className="muted inherited"> from {link(c.inheritedFrom)}</small>}
      {c.note && <span className="muted"> {c.note}</span>}
      {!c.inheritedFrom && (
        <CoverageActions
          c={c}
          onEdit={() => {
            setEditing(c);
            setNotice(null);
          }}
          onRemoved={async () => {
            setNotice("Coverage removed.");
            await refresh();
          }}
        />
      )}
    </li>
  );

  return (
    <section aria-label="Layers">
      <h2>Layers</h2>
      <Issues issues={issues} />
      {shown.length === 0 ? (
        <p className="muted">
          {allHere.length === 0
            ? "Nothing covers this place yet: no ruler, culture or faith."
            : `Nothing covers this place in ${dateLabel}.`}
        </p>
      ) : (
        <dl className="layers">
          {byLayer(shown).map(([name, cs]) => (
            <Fragment key={name}>
              <dt>{name}</dt>
              <dd>
                <ul>{cs.map(item)}</ul>
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {!allDates && allHere.length > 0 && (
        <button className="link" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Only ${dateLabel}` : `Every date (${allHere.length})`}
        </button>
      )}
      {zones.length > 0 && <Zones zones={zones} onNotice={setNotice} />}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {editing ? (
        <CoverageForm
          key={editing === "new" ? "new" : editing.id}
          layers={layers}
          fixed={{ place: { id: self, name: view.entry.name, type: view.entry.type } }}
          zones={zones}
          initial={editing === "new" ? null : editing}
          onDone={async (message) => {
            setEditing(null);
            setNotice(message);
            await refresh();
          }}
        />
      ) : (
        <button
          onClick={() => {
            setEditing("new");
            setNotice(null);
          }}
        >
          Add a coverage
        </button>
      )}
    </section>
  );
}

/** The parts of a place, each of which can become a place of its own. */
function Zones({
  zones,
  onNotice,
}: {
  zones: EntryView["territory"]["zones"];
  onNotice: (m: string | null) => void;
}) {
  const world = useWorldId();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const { to } = useCursor();
  const [promoting, setPromoting] = useState<string | null>(null);
  // A part becomes a Place of a form: a district, a structure, a stretch of land.
  const { data: library } = useLibrary();
  const forms = (library?.blocks ?? []).filter((b) => b.slot === "form");
  const [form, setForm] = useState("form-district");
  return (
    <div className="zones" aria-label="Parts">
      <h3>Parts</h3>
      <ul>
        {zones.map((z) => (
          <li key={z.id} data-testid="zone">
            {z.name}
            {z.note && <span className="muted"> {z.note}</span>}{" "}
            {promoting === z.id ? (
              <span className="row">
                <select
                  aria-label="Form of the new place"
                  value={form}
                  onChange={(e) => setForm(e.target.value)}
                >
                  {forms.map((b) => (
                    <option key={b.id} value={b.id} title={b.meaning}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={async () => {
                    try {
                      const { id } = await api.promoteZone(world, z.id, {
                        type: "place",
                        ...(forms.some((b) => b.id === form) ? { kind: form } : {}),
                      });
                      setPromoting(null);
                      await refresh();
                      void navigate(to(`/e/${id}`));
                    } catch (ex) {
                      onNotice((ex as Error).message);
                    }
                  }}
                >
                  Create the place
                </button>
                <button className="link" onClick={() => setPromoting(null)}>
                  Cancel
                </button>
              </span>
            ) : (
              <>
                <button className="link" onClick={() => setPromoting(z.id)}>
                  Make it a place
                </button>
                <button
                  className="link"
                  aria-label={`Remove part ${z.name}`}
                  onClick={async () => {
                    await api.deleteZone(world, z.id);
                    onNotice(`Part “${z.name}” removed, with what covered it.`);
                    await refresh();
                  }}
                >
                  ×
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The "Territory" section of a country, culture, faith...: the places it covers. */
function HeldTerritory({ view, link, layers }: { view: EntryView; link: LinkFn; layers: Layer[] }) {
  const refresh = useRefresh();
  const { cursor, allDates } = useCursor();
  const { held, issues } = view.territory;
  const [editing, setEditing] = useState<CoverageView | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = allDates || showAll ? held : held.filter((c) => c.current);
  const dateLabel = cursor.ok ? cursor.label : "this date";
  const self = view.entry;

  return (
    <section aria-label="Territory">
      <h2>Territory</h2>
      <Issues issues={issues} />
      {shown.length === 0 ? (
        <p className="muted">
          {held.length === 0 ? "Covers no place yet." : `Covers no place in ${dateLabel}.`}
        </p>
      ) : (
        <dl className="layers">
          {byLayer(shown).map(([name, cs]) => (
            <Fragment key={name}>
              <dt>{name}</dt>
              <dd>
                <ul>
                  {cs.map((c) => (
                    <li key={c.id} className={c.current ? "current" : "past"} data-testid="held">
                      {link(c.place)}
                      {c.zone && <> ({c.zone.name})</>} <span className="muted">{details(c)}</span>
                      {c.time && <small className="muted"> {c.time}</small>}
                      {c.note && <span className="muted"> {c.note}</span>}
                      <CoverageActions
                        c={c}
                        onEdit={() => {
                          setEditing(c);
                          setNotice(null);
                        }}
                        onRemoved={async () => {
                          setNotice("Coverage removed.");
                          await refresh();
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {!allDates && held.length > shown.length && (
        <button className="link" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Only ${dateLabel}` : `Every date (${held.length})`}
        </button>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {editing ? (
        <CoverageForm
          key={editing === "new" ? "new" : editing.id}
          layers={layers.filter((l) => view.territory.holderLayers.includes(l.id))}
          fixed={{ holder: { id: self.id, name: self.name, type: self.type } }}
          zones={[]}
          initial={editing === "new" ? null : editing}
          onDone={async (message) => {
            setEditing(null);
            setNotice(message);
            await refresh();
          }}
        />
      ) : (
        <button
          onClick={() => {
            setEditing("new");
            setNotice(null);
          }}
        >
          Add territory
        </button>
      )}
    </section>
  );
}

/**
 * Add or edit a coverage. From a place page the place is fixed; from a holder's page the
 * holder is. Only the layers that accept the holder's type are offered.
 */
function CoverageForm({
  layers,
  fixed,
  zones,
  initial,
  onDone,
}: {
  layers: Layer[];
  fixed: { place?: Ref; holder?: Ref };
  zones: { id: string; name: string }[];
  initial: CoverageView | null;
  onDone: (message: string | null) => void;
}) {
  const world = useWorldId();
  const { data: info } = useWorld();
  const [place, setPlace] = useState<string | null>(initial?.place.id ?? fixed.place?.id ?? null);
  const [holder, setHolder] = useState<string | null>(initial?.holder.id ?? fixed.holder?.id ?? null);
  const [holderType, setHolderType] = useState<string | null>(
    initial?.holder.type ?? fixed.holder?.type ?? null,
  );
  // An old type (Culture) stands for its new one (a Group): the server checks the kind.
  const accepts = (l: Layer) =>
    !holderType ||
    l.holderTypes.length === 0 ||
    (info
      ? l.holderTypes.some((ht) =>
          isA(
            info.types,
            holderType,
            LEGACY_TYPES[ht] && !info.types.some((x) => x.id === ht) ? LEGACY_TYPES[ht]!.type : ht,
          ),
        )
      : true);
  const offered = layers.filter(accepts);
  const [layerId, setLayerId] = useState(initial?.layer ?? offered[0]?.id ?? layers[0]?.id ?? "");
  const layer = layers.find((l) => l.id === layerId);
  const [strength, setStrength] = useState(initial?.strength ?? layer?.strengths[0] ?? "");
  const [zone, setZone] = useState<string>(initial?.zone?.id ?? "");
  const [newZone, setNewZone] = useState("");
  const [share, setShare] = useState(initial?.share !== null && initial ? String(initial.share) : "");
  const [certainty, setCertainty] = useState<Certainty>(initial?.certainty ?? "certain");
  const [time, setTime] = useState(initial?.timeText ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [terms, setTerms] = useState<string[]>(initial?.terms.map((t) => t.id) ?? []);
  const [err, setErr] = useState<string | null>(null);
  const isHolding = layerId === HOLDINGS_LAYER.id;
  // Parts of the place: the place's own on its page; on a holder page only an edited coverage's.
  const zoneChoices = fixed.place ? zones : initial?.zone ? [initial.zone] : [];

  const pickLayer = (id: string) => {
    setLayerId(id);
    const next = layers.find((l) => l.id === id);
    if (next && !next.strengths.includes(strength)) setStrength(next.strengths[0] ?? "");
  };

  return (
    <form
      className="card coverage-form"
      aria-label="Coverage"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!place || !holder) {
          setErr(fixed.place ? "Pick who or what covers this place." : "Pick a place.");
          return;
        }
        const input: CoverageInput = {
          layer: layerId,
          place,
          holder,
          strength,
          certainty,
          share: share.trim() === "" ? null : Number(share),
          time: time.trim(),
          note: note.trim(),
          terms: isHolding ? terms : [],
          ...(zone === "new" ? { newZone: newZone.trim() } : { zone: zone || null }),
        };
        try {
          if (initial) await api.updateCoverage(world, initial.id, input);
          else await api.addCoverage(world, input);
          onDone(initial ? "Coverage saved." : "Coverage added.");
        } catch (ex) {
          setErr((ex as Error).message);
        }
      }}
    >
      <label>
        Layer{" "}
        <select aria-label="Layer" value={layerId} onChange={(e) => pickLayer(e.target.value)}>
          {(offered.some((l) => l.id === layerId) ? offered : layers).map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {!fixed.place && (
        <EntryPicker
          world={world}
          label="Place"
          placeholder="Which place…"
          value={initial?.place.name ?? null}
          onPick={(h) => setPlace(h?.id ?? null)}
        />
      )}
      {!fixed.holder && (
        <EntryPicker
          world={world}
          label="Holder"
          placeholder="Who or what: a country, a culture, a faith…"
          value={initial?.holder.name ?? null}
          onPick={(h) => {
            setHolder(h?.id ?? null);
            setHolderType(h?.type ?? null);
          }}
        />
      )}
      <label>
        {isHolding ? "Tenure" : "Strength"}{" "}
        <select aria-label="Strength" value={strength} onChange={(e) => setStrength(e.target.value)}>
          {(layer?.strengths ?? []).map((s) => (
            <option key={s} value={s} title={HOLDING_TENURES.find((x) => x.id === s)?.meaning}>
              {s}
            </option>
          ))}
        </select>
      </label>
      {isHolding && (
        <p className="muted tenure-meaning">{HOLDING_TENURES.find((x) => x.id === strength)?.meaning}</p>
      )}
      {isHolding && (
        <fieldset className="holding-terms" aria-label="Terms of the holding">
          <legend>Terms</legend>
          {TERM_FAMILIES.map((family) => (
            <div key={family} className="term-family">
              <strong>{family}</strong>
              {HOLDING_TERMS.filter((t) => t.family === family).map((t) => {
                const ruledOut = termConflicts(strength, [t.id]).length > 0;
                return (
                  <label key={t.id} title={t.meaning} className={ruledOut ? "muted" : ""}>
                    <input
                      type="checkbox"
                      checked={terms.includes(t.id)}
                      disabled={ruledOut && !terms.includes(t.id)}
                      onChange={(e) =>
                        setTerms(e.target.checked ? [...terms, t.id] : terms.filter((x) => x !== t.id))
                      }
                    />{" "}
                    {t.name}
                  </label>
                );
              })}
            </div>
          ))}
        </fieldset>
      )}
      <label>
        Share{" "}
        <input
          aria-label="Share in percent"
          type="number"
          min={0}
          max={100}
          step="any"
          placeholder="%"
          value={share}
          onChange={(e) => setShare(e.target.value)}
        />
      </label>
      <label>
        Where{" "}
        <select aria-label="Part of the place" value={zone} onChange={(e) => setZone(e.target.value)}>
          <option value="">The whole place</option>
          {zoneChoices.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
          <option value="new">A new part…</option>
        </select>
      </label>
      {zone === "new" && (
        <input
          aria-label="Name of the new part"
          placeholder="e.g. Royal Hungary"
          value={newZone}
          onChange={(e) => setNewZone(e.target.value)}
          required
        />
      )}
      <label>
        Certainty{" "}
        <select
          aria-label="Certainty"
          value={certainty}
          onChange={(e) => setCertainty(e.target.value as Certainty)}
        >
          {CERTAINTIES.map((c) => (
            <option key={c} value={c}>
              {CERTAINTY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <label>
        When{" "}
        <input
          aria-label="When the coverage held"
          placeholder="e.g. 1541..1699, empty while both exist"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      <label>
        Note <input aria-label="Coverage note" value={note} onChange={(e) => setNote(e.target.value)} />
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
