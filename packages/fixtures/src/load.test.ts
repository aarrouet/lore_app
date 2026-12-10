import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WorldIndex } from "@lore/core";
import { checkConsistency, loadEarth, loadFixtureWorld } from "./index.js";

function makeWorld(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "lore-fixture-"));
  writeFileSync(
    join(dir, "world.json"),
    JSON.stringify({ name: "Tiny", levels: ["1"], calendars: [{ use: "gregorian-standard" }] }),
  );
  mkdirSync(join(dir, "1"));
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(dir, "1", name), JSON.stringify(content));
  return dir;
}

describe("fixture loader", () => {
  it("rejects an unknown level", () => {
    expect(() => loadEarth({ upTo: "atlantis" })).toThrow(/Unknown level/);
  });

  it("rejects duplicate keys, unknown types and broken references", () => {
    const place = { key: "a", type: "city", title: "A" };
    expect(() => loadFixtureWorld(makeWorld({ "p.json": [place, place] }))).toThrow(/duplicate key/);
    expect(() => loadFixtureWorld(makeWorld({ "p.json": [{ ...place, type: "dragon" }] }))).toThrow(
      /unknown type/,
    );
    expect(() => loadFixtureWorld(makeWorld({ "p.json": [{ ...place, parents: [{ key: "b" }] }] }))).toThrow(
      /unknown key "b"/,
    );
    expect(() =>
      loadFixtureWorld(
        makeWorld({ "p.json": [place], "relations.json": [{ kind: "likes", from: "a", to: "a" }] }),
      ),
    ).toThrow(/unknown relation kind/);
  });

  it("rejects bad dates with the file and item in the message", () => {
    expect(() =>
      loadFixtureWorld(makeWorld({ "p.json": [{ key: "a", type: "city", title: "A", time: "1900-02-29" }] })),
    ).toThrow(/item 0 \(a\) time: .*outside/);
  });

  it("rejects locations on things that are not events", () => {
    const bad = [
      { key: "a", type: "city", title: "A" },
      { key: "b", type: "character", title: "B", location: "a" },
    ];
    expect(() => loadFixtureWorld(makeWorld({ "p.json": bad }))).toThrow(/only events/);
  });

  it("reports inconsistent lore", () => {
    const dir = makeWorld({
      "p.json": [
        { key: "town", type: "city", title: "Town" },
        { key: "hero", type: "character", title: "Hero", time: "1000..1050" },
        {
          key: "war",
          type: "war",
          title: "War",
          time: "1100..1110",
          location: "town",
          participants: [{ key: "hero", role: "soldier" }],
        },
        { key: "battle", type: "battle", title: "Battle", time: "1200", location: "town", parent: "war" },
      ],
    });
    const codes = checkConsistency(new WorldIndex(loadFixtureWorld(dir).data)).map((i) => i.code);
    expect(codes.sort()).toEqual(["participant-not-alive", "sub-event-outside-parent"]);
  });
});
