import { useEffect, useState } from "react";

interface Preview {
  world: string;
  year: number;
  entries: number;
  alive: { id: string; name: string }[];
  states: { id: string; name: string }[];
  events: { id: string; title: string; date: string | null; importance: number }[];
}

/** Phase 1 screen: proves the browser, the server and the Earth test world are wired together. */
export function App() {
  const [health, setHealth] = useState<string>("checking…");
  const [year, setYear] = useState(1500);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((b: { status: string; version: string }) => setHealth(`${b.status} (v${b.version})`))
      .catch(() => setHealth("unreachable"));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/dev/earth?year=${year}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((b: Preview) => {
        setPreview(b);
        setError(null);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [year]);

  return (
    <main>
      <header>
        <h1>Lore app</h1>
        <p>
          Server: <strong data-testid="health">{health}</strong>
        </p>
      </header>

      <section>
        <h2>{preview?.world ?? "Earth"} preview</h2>
        <label>
          Year{" "}
          <input
            type="number"
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />
        </label>
        <input
          type="range"
          aria-label="Year slider"
          min={-400}
          max={1900}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        />
        {error && <p role="alert">Could not load: {error}</p>}
        {preview && (
          <div className="columns">
            <div>
              <h3>States in {preview.year}</h3>
              <ul data-testid="states">
                {preview.states.map((s) => (
                  <li key={s.id}>{s.name}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>People alive in {preview.year}</h3>
              <ul data-testid="alive">
                {preview.alive.map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Key events in the next 100 years</h3>
              <ul data-testid="events">
                {preview.events.map((e) => (
                  <li key={e.id}>
                    {e.date}: {e.title}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
