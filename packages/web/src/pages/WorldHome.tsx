import { Link } from "react-router";
import { useCursor, useWorld } from "../hooks.js";

export function WorldHome() {
  const { data: world } = useWorld();
  const { to } = useCursor();
  if (!world) return null;
  const total = Object.values(world.counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <h1>{world.name}</h1>
      <p>
        {total} entries. Pick a type on the left, search at the top, or{" "}
        <Link to={to("/new")}>write a new entry</Link>.
      </p>
      <p className="muted">
        The date box sets the moment every page is shown at. Type a year like <code>1574</code>, a day like{" "}
        <code>1453-05-29</code>, a year before year 1 like <code>44 BC</code>, or another calendar like{" "}
        <code>julian:1582-10-04</code>.
      </p>
      {world.tags.length > 0 && (
        <p className="tags">
          {world.tags.slice(0, 40).map((t) => (
            <Link key={t.tag} to={to(`/list?tag=${encodeURIComponent(t.tag)}`)} className="tag">
              {t.tag} <small>{t.count}</small>
            </Link>
          ))}
        </p>
      )}
    </>
  );
}
