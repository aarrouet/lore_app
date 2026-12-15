/**
 * Command line for worlds written as fixture folders (see .claude/skills/fill-lore-world).
 *
 *   pnpm world new <dir> "<World name>"   start a fixture folder
 *   pnpm world check <dir>                load it, run every check, list problems
 *   pnpm world build <dir>                write exports/<name>.lore.json for the app's Import button
 *   pnpm world import <dir> [--replace]   create the world straight in the app's worlds folder
 *   pnpm world catalog [outDir]           write the reference lists of every id the folder may use
 *
 * Paths are read from the folder the command was typed in.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACCESSIONS,
  CERTAINTIES,
  COMMON_EVENT_ROLES,
  DEFAULT_BLOCKS,
  DEFAULT_FIELDS,
  DEFAULT_LAYERS,
  DEFAULT_PRESETS,
  DEFAULT_RANKS,
  DEFAULT_RELATION_KINDS,
  DEFAULT_SLOTS,
  DEFAULT_STANDINGS,
  DEFAULT_TYPES,
  EVENT_PLACE_ROLES,
  EVENT_ROLES,
  EVENT_THING_ROLES,
  GROUP_STANDINGS,
  HOLDING_TENURES,
  IMPORTANCE_LEVELS,
  LEGACY_TYPES,
  OBLIGATIONS,
  ROLE_KINDS,
  SIDE_RESULTS,
  STATUSES,
  SUBJECT_KINDS,
  TRANSITION_KINDS,
  WorldIndex,
} from "@lore/core";
import { checkConsistency, loadFixtureWorld } from "@lore/fixtures";
import { WorldRegistry } from "./db/registry.js";
import { EXPORT_FORMAT, EXPORT_VERSION } from "./routes/worlds.js";

const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const typedIn = process.env.INIT_CWD ?? process.cwd();
const at = (p: string) => resolve(typedIn, p);
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Load the folder, then import it into a throwaway database to run the app's own checks. */
function loadAndCheck(dir: string) {
  if (!existsSync(join(dir, "world.json"))) fail(`No world.json in ${dir}`);
  let loaded;
  try {
    loaded = loadFixtureWorld(dir);
  } catch (err) {
    fail(`ERROR (the world does not load; fix this first):\n  ${(err as Error).message}`);
  }
  const issues: string[] = checkConsistency(new WorldIndex(loaded.data)).map(
    (i) => `${i.code} [${i.entry}] ${i.message}`,
  );
  const tmp = mkdtempSync(join(tmpdir(), "lore-check-"));
  const registry = new WorldRegistry(tmp);
  let exported;
  try {
    const info = registry.create(loaded.data, loaded.data.name);
    const w = registry.world(info.id);
    for (const i of w.blocks.issues()) issues.push(`block-${i.code} [${i.entry}] ${i.message}`);
    for (const i of w.polity.issues()) issues.push(`polity-${i.code} [${i.polity}] ${i.message}`);
    for (const i of w.territory.issues()) issues.push(`coverage-${i.code} [${i.place}] ${i.message}`);
    exported = w.exportData();
  } catch (err) {
    fail(`ERROR (the app refuses the world):\n  ${(err as Error).message}`);
  } finally {
    registry.close?.();
    rmSync(tmp, { recursive: true, force: true });
  }
  return { loaded, issues: [...new Set(issues)], exported };
}

function summary(data: ReturnType<typeof loadFixtureWorld>["data"]): string {
  const byType = new Map<string, number>();
  for (const e of data.entries) byType.set(e.type, (byType.get(e.type) ?? 0) + 1);
  const types = [...byType].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`);
  return [
    `Entries: ${data.entries.length} (${types.join(", ")})`,
    `Relations ${data.relations.length}, coverages ${data.territory.coverages.length}, reigns ${data.polity.reigns.length}, offices ${data.polity.offices.length}, members ${data.polity.memberships.length}, subjects ${data.polity.subjects.length}`,
    `Picks ${data.blocks.picks.length}, transitions ${data.transitions.length}, research tags ${data.researchTags.length}, field values ${data.fieldValues.length}`,
  ].join("\n");
}

function cmdNew(dir: string, name: string) {
  if (existsSync(join(dir, "world.json"))) fail(`${dir} already has a world.json`);
  mkdirSync(join(dir, "1-world"), { recursive: true });
  writeFileSync(
    join(dir, "world.json"),
    JSON.stringify({ name, levels: ["1-world"], calendars: [{ use: "gregorian-standard" }] }, null, 2) + "\n",
  );
  for (const f of [
    "places",
    "places.blocks",
    "polities",
    "polities.blocks",
    "groups",
    "groups.blocks",
    "people",
    "people.blocks",
    "things",
    "ideas",
    "life",
    "events",
    "events.blocks",
    "relations",
    "coverages",
    "transitions",
    "research",
  ])
    writeFileSync(join(dir, "1-world", `${f}.json`), "[]\n");
  writeFileSync(
    join(dir, "1-world", "governance.json"),
    JSON.stringify({ reigns: [], members: [], offices: [], subjects: [] }, null, 2) + "\n",
  );
  console.log(`Started ${dir}. Next: fill the files, then run: pnpm world check ${dir}`);
}

function cmdCheck(dir: string) {
  const { loaded, issues } = loadAndCheck(dir);
  console.log(summary(loaded.data));
  if (!issues.length) console.log("\nNo problems found.");
  else {
    console.log(`\n${issues.length} warning(s):`);
    for (const i of issues) console.log(`  - ${i}`);
  }
}

function cmdBuild(dir: string) {
  const { loaded, issues, exported } = loadAndCheck(dir);
  const out = join(repoRoot, "exports", `${slug(loaded.data.name) || "world"}.lore.json`);
  mkdirSync(join(repoRoot, "exports"), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify({
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      data: exported,
    }),
  );
  console.log(summary(loaded.data));
  console.log(`\n${issues.length} warning(s). Wrote ${out}: open the app, then "Import" on the world list.`);
}

function cmdImport(dir: string, replace: boolean) {
  const { loaded, issues } = loadAndCheck(dir);
  const worldsDir = process.env.LORE_WORLDS_DIR ?? join(repoRoot, "worlds");
  const registry = new WorldRegistry(worldsDir);
  const name = loaded.data.name;
  const same = registry.list().filter((w) => w.name === name);
  if (same.length && !replace)
    fail(`A world named "${name}" already exists. Add --replace to move it to the trash and import again.`);
  for (const w of same) registry.delete(w.id);
  const info = registry.create(loaded.data, name);
  console.log(summary(loaded.data));
  console.log(
    `\n${issues.length} warning(s). Created "${info.name}" in ${worldsDir}.` +
      (same.length ? ` The old copy is in ${join(worldsDir, ".trash")}.` : "") +
      " Reload the app's world list (restart `pnpm dev` if it was running during a --replace).",
  );
}

/* ----------------------------- catalog ------------------------------ */

const list = (xs: readonly string[]) => xs.map((x) => `\`${x}\``).join(", ");

function catalogCore(): string {
  const L: string[] = [];
  L.push("# Lore app catalog: every id a fixture folder may use", "");
  L.push("Generated by `pnpm world catalog`. Do not edit by hand.", "");

  L.push("## Entry types (`type` in entry files)", "");
  L.push("| id | name | parent |", "|---|---|---|");
  for (const t of DEFAULT_TYPES) L.push(`| \`${t.id}\` | ${t.name} | ${t.parent ?? ""} |`);
  L.push(
    "",
    "Old shorthands still accepted (they add their picks): " + list(Object.keys(LEGACY_TYPES)) + ".",
    "",
  );
  L.push("Prefer the real types above and give form/kind/nature with picks.", "");

  L.push("## Fields (`fields` on an entry)", "");
  L.push(
    'A field belongs to a type and its sub-types. `entry` fields take `{ "entry": "key" }` and only the target types listed; `choice` fields take exactly one of the options; `number` takes a number; `text` a string. Time-varying fields may be a list of `{ "value": ..., "time": ".." }`. `when` = the field only shows on entries holding one of those blocks.',
    "",
  );
  L.push("| type | key | label | kind | targets / options | when | dated |", "|---|---|---|---|---|---|---|");
  for (const f of DEFAULT_FIELDS) {
    const extra = f.kind === "choice" ? (f.options ?? []).join(" / ") : (f.targets ?? []).join(", ");
    L.push(
      `| ${f.type} | \`${f.key}\` | ${f.label} | ${f.kind} | ${extra} | ${(f.when ?? []).join(", ")} | ${f.timeVarying ? "yes" : ""} |`,
    );
  }
  L.push("");

  L.push("## Relation kinds (`kind` in relations.json)", "");
  L.push("| id | from → to reads | reverse | category | symmetric |", "|---|---|---|---|---|");
  for (const k of DEFAULT_RELATION_KINDS)
    L.push(`| \`${k.id}\` | ${k.forward} | ${k.reverse} | ${k.category} | ${k.symmetric ? "yes" : ""} |`);
  L.push(
    "",
    "Between two people, `parent_of`, `sibling_of`, `spouse_of`, `lover_of`, `friend_of`, `rival_of`, `enemy_of` and `mentor_of` become the Family, Partners, Relationships and Roles sections when the world opens. `parent_of` with role `adoptive` makes an adoptive parent, role `natural` an illegitimate child.",
    "",
  );

  L.push("## Territory layers (`layer` and `strength` in coverages.json)", "");
  L.push("| layer | name | holder types | strengths |", "|---|---|---|---|");
  for (const l of DEFAULT_LAYERS)
    L.push(`| \`${l.id}\` | ${l.name} | ${(l.holderTypes ?? []).join(", ")} | ${list(l.strengths)} |`);
  L.push("", "Landholding tenures (strength on the `holdings` layer):", "");
  for (const t of HOLDING_TENURES) L.push(`- \`${t.id}\`: ${t.meaning}`);
  L.push("");

  L.push("## Fixed word lists", "");
  L.push(`- Statuses: ${list(STATUSES)}`);
  L.push(`- Certainties (coverages): ${list(CERTAINTIES)}`);
  L.push(`- Accessions (reign \`how\`): ${list(ACCESSIONS)}`);
  L.push(`- Subject kinds: ${list(SUBJECT_KINDS)}`);
  L.push(`- Obligations: ${list(OBLIGATIONS)}`);
  L.push(`- Transition kinds: ${list(TRANSITION_KINDS)}`);
  L.push(`- Event place roles: ${list(EVENT_PLACE_ROLES)}`);
  L.push(`- Event thing roles: ${list(EVENT_THING_ROLES)}`);
  L.push(`- Side results: ${list(SIDE_RESULTS)}`);
  L.push(`- Participant roles any event: ${list(COMMON_EVENT_ROLES)}`);
  L.push("", "Participant roles suggested by event kind (any word works):", "");
  for (const [k, roles] of Object.entries(EVENT_ROLES)) L.push(`- \`${k}\`: ${list(roles)}`);
  L.push("", "Polity member standings by kind of member (any word works):", "");
  for (const [k, s] of Object.entries(DEFAULT_STANDINGS)) L.push(`- ${k}: ${list(s)}`);
  L.push(
    "",
    `Group member standings: ${list(GROUP_STANDINGS)}`,
    "",
    "Office ranks suggested by group kind:",
    "",
  );
  for (const [k, s] of Object.entries(DEFAULT_RANKS)) L.push(`- \`${k}\`: ${list(s)}`);
  L.push("", "Person-to-person role kinds (set in the app, on the person page):", "");
  L.push(ROLE_KINDS.map((r) => `${r.id} (${r.forward} / ${r.reverse})`).join("; "), "");

  L.push("## Importance (1 to 10)", "");
  for (const i of IMPORTANCE_LEVELS) L.push(`- ${i.value} ${i.name}: ${i.meaning}`);
  L.push("");

  L.push('## Presets (`{ "entry": key, "preset": id }` in a blocks file)', "");
  L.push("| id | for | name | blocks |", "|---|---|---|---|");
  for (const p of DEFAULT_PRESETS)
    L.push(`| \`${p.id}\` | ${p.appliesTo} | ${p.name}: ${p.meaning} | ${list(p.blocks)} |`);
  L.push("");
  return L.join("\n");
}

/** One file per entry family: the slots it has, and the blocks of each slot. */
function catalogBlocks(): Map<string, string> {
  const families: Record<string, string[]> = {
    person: ["person"],
    place: ["place"],
    group: ["group", "religion", "religion-family", "faith"],
    polity: ["polity", "state", "city-state", "tribe", "province", "government"],
    event: ["event", "era"],
  };
  const familyOf = (appliesTo: readonly string[]) =>
    Object.keys(families).find((f) => appliesTo.some((a) => families[f]!.includes(a))) ?? "other";
  const blocksBySlot = new Map<string, typeof DEFAULT_BLOCKS>();
  for (const b of DEFAULT_BLOCKS) {
    if (b.hidden) continue;
    blocksBySlot.set(b.slot, [...(blocksBySlot.get(b.slot) ?? []), b]);
  }
  const out = new Map<string, string[]>();
  for (const s of [...DEFAULT_SLOTS].sort((a, b) => a.sort - b.sort)) {
    const fam = familyOf(s.appliesTo);
    const L = out.get(fam) ?? [
      `# Blocks for ${fam} entries`,
      "",
      'Generated by `pnpm world catalog`. A pick is `{ "entry": key, "block": id }` (optional `time`, `level`, `note`, `event`). The slot is found from the block. `one` slots hold one block at a time (date the picks to change it); `many` slots hold several. A slot marked *opens with* only applies when the entry also picks one of those blocks.',
      "",
    ];
    const head = [`## ${s.group} · ${s.name} (\`${s.id}\`)`, ""];
    const meta = [
      `for ${s.appliesTo.join(", ")}`,
      s.mode === "one" ? "one" : `many${s.softLimit ? ` (up to ${s.softLimit})` : ""}`,
      s.when.length ? `opens with ${list(s.when)}` : "",
      s.levels.length ? `levels ${list(s.levels)}` : "",
      s.from.length ? `also takes blocks of ${list(s.from)}` : "",
      s.authorOnly ? "author only" : "",
    ].filter(Boolean);
    L.push(...head, meta.join(" · "), "");
    for (const b of blocksBySlot.get(s.id) ?? []) {
      const extra = [
        b.requires ? `needs: ${b.requires.text}` : "",
        b.incompatible.length || b.opposite
          ? `conflicts: ${[...b.incompatible, ...(b.opposite ? [b.opposite] : [])].join(", ")}`
          : "",
      ].filter(Boolean);
      L.push(
        `- \`${b.id}\` ${b.name}${b.meaning ? `: ${b.meaning}` : ""}${extra.length ? ` (${extra.join("; ")})` : ""}`,
      );
    }
    L.push("");
    out.set(fam, L);
  }
  return new Map([...out].map(([k, v]) => [k, v.join("\n")]));
}

function cmdCatalog(outDir: string) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "catalog.md"), catalogCore());
  for (const [fam, text] of catalogBlocks()) writeFileSync(join(outDir, `blocks-${fam}.md`), text);
  console.log(
    `Wrote ${readdirSync(outDir)
      .filter((f) => f.startsWith("catalog") || f.startsWith("blocks-"))
      .join(", ")} in ${outDir}`,
  );
}

const [cmd, ...args] = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith("--"));
switch (cmd) {
  case "new":
    if (positional.length < 2) fail('Usage: pnpm world new <dir> "<World name>"');
    cmdNew(at(positional[0]!), positional.slice(1).join(" "));
    break;
  case "check":
    if (!positional[0]) fail("Usage: pnpm world check <dir>");
    cmdCheck(at(positional[0]));
    break;
  case "build":
    if (!positional[0]) fail("Usage: pnpm world build <dir>");
    cmdBuild(at(positional[0]));
    break;
  case "import":
    if (!positional[0]) fail("Usage: pnpm world import <dir> [--replace]");
    cmdImport(at(positional[0]), args.includes("--replace"));
    break;
  case "catalog":
    cmdCatalog(
      positional[0] ? at(positional[0]) : join(repoRoot, ".claude/skills/fill-lore-world/references"),
    );
    break;
  default:
    fail(
      "Commands: new <dir> <name> | check <dir> | build <dir> | import <dir> [--replace] | catalog [outDir]",
    );
}
