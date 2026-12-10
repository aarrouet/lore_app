/** First screen: every world, with create, rename, duplicate, export, import and delete. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { type WorldInfo, api } from "../api.js";

export function WorldPicker() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: worlds, error, isLoading } = useQuery({ queryKey: ["worlds"], queryFn: api.worlds });
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<"blank" | "earth">("blank");
  const [message, setMessage] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["worlds"] });

  const create = useMutation({
    mutationFn: () => api.createWorld(name.trim(), template),
    onSuccess: (w) => {
      setName("");
      void refresh();
      void navigate(`/w/${w.id}`);
    },
    onError: (e) => setMessage(e.message),
  });

  const importFile = async (file: File) => {
    try {
      const w = await api.importWorld(JSON.parse(await file.text()));
      setMessage(`Imported “${w.name}”.`);
      void refresh();
    } catch (e) {
      setMessage(`Could not import ${file.name}: ${(e as Error).message}`);
    }
  };

  return (
    <main className="picker-page">
      <h1>Your worlds</h1>
      {isLoading && <p>Loading…</p>}
      {error && <p className="error">{error.message}</p>}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <ul className="world-list">
        {worlds?.map((w) => (
          <WorldCard key={w.id} world={w} onChanged={refresh} onMessage={setMessage} />
        ))}
        {worlds?.length === 0 && <li className="muted">No worlds yet. Create one below.</li>}
      </ul>

      <section className="card">
        <h2>New world</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <label>
            Name <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Start from{" "}
            <select value={template} onChange={(e) => setTemplate(e.target.value as "blank" | "earth")}>
              <option value="blank">A blank world</option>
              <option value="earth">The Earth test world</option>
            </select>
          </label>
          <button type="submit" disabled={create.isPending}>
            Create world
          </button>
        </form>
        <label className="import">
          Import a world file{" "}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </section>
    </main>
  );
}

function WorldCard({
  world,
  onChanged,
  onMessage,
}: {
  world: WorldInfo;
  onChanged: () => void;
  onMessage: (m: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(world.name);
  const run = (fn: () => Promise<unknown>, done?: string) => async () => {
    try {
      await fn();
      if (done) onMessage(done);
      onChanged();
    } catch (e) {
      onMessage((e as Error).message);
    }
  };

  return (
    <li className="world-card" data-testid="world-card">
      {renaming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.renameWorld(world.id, name))();
            setRenaming(false);
          }}
        >
          <input aria-label="World name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button type="submit">Save</button>
          <button type="button" onClick={() => setRenaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <Link className="world-name" to={`/w/${world.id}`}>
          {world.name}
        </Link>
      )}
      <small className="muted">Edited {new Date(world.updatedAt).toLocaleString("en")}</small>
      {confirming ? (
        <span className="confirm" role="alert">
          Delete “{world.name}”? It moves to the trash folder.{" "}
          <button
            className="danger"
            onClick={run(() => api.deleteWorld(world.id), `Deleted “${world.name}”.`)}
          >
            Yes, delete
          </button>
          <button onClick={() => setConfirming(false)}>Cancel</button>
        </span>
      ) : (
        <span className="actions">
          <button onClick={() => setRenaming(true)}>Rename</button>
          <button onClick={run(() => api.duplicateWorld(world.id), `Duplicated “${world.name}”.`)}>
            Duplicate
          </button>
          <a className="button" href={api.exportUrl(world.id)} download>
            Export
          </a>
          <button onClick={() => setConfirming(true)}>Delete</button>
        </span>
      )}
    </li>
  );
}
