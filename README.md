# lore_app

A worldbuilding app: a wiki for every entry of your universe, nested maps, a chronology with custom calendars, and a relationship graph, all sharing one time cursor and one filter bar.

Design: see the "Lore app design spec" and "Lore app implementation plan" docs.

## Requirements

- Node.js 22.12 or newer
- pnpm 10 (`corepack enable` installs it)

## Commands

```sh
pnpm install          # install everything
pnpm dev              # server on :3001 + web app on http://localhost:5173
pnpm test             # unit and feature tests (Vitest)
pnpm test:e2e         # browser tests (Playwright) on ports 3101/5273 with a throwaway worlds folder;
                      # run `pnpm exec playwright install chromium` once first
pnpm lint             # ESLint
pnpm format           # Prettier
pnpm typecheck        # TypeScript in every package
```

## Packages

| Package             | What it holds                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core`     | Calendar engine, date spans, time rule, filter language, world model and reference queries. No UI, no database. |
| `packages/fixtures` | The Earth test world as JSON, its loader and consistency checks.                                                |
| `packages/server`   | Fastify API. One SQLite file per world in `worlds/`, plus `worlds/app.db` listing them.                         |
| `packages/web`      | React app.                                                                                                      |
| `e2e`               | Playwright feature tests.                                                                                       |

## Using the app

`pnpm dev` opens the world picker. The first start creates an "Earth (test world)" with levels 1 and 2 so there is something to explore (set `LORE_SEED_EARTH=0` to skip it). Worlds live in `worlds/` (change it with `LORE_WORLDS_DIR`); deleted worlds move to `worlds/.trash/`.

Inside a world, the date box in the top bar sets the moment every page is shown at: names, capitals, rulers, borders and who is alive all follow it. In the editor, type `@` to link another entry, or to create a draft entry for a name that does not exist yet.

## People

A person's page has its own sections:

- **Family**: parents (biological, adoptive, raised by, guardian, step or created; legitimacy over time; an optional separation such as "given up in 1191"; known, secret, believed or rumoured), children grouped by the other parent, and siblings, grandparents, aunts, cousins, in-laws and step-relatives worked out from those links. "Show what the world believes" swaps secret parents for believed ones. Relatives can be hidden from a page or pinned to add feelings and notes.
- **Partners**: betrothed, married, consort... as phases over time; a partner's death ends it and the survivor shows as widowed; a link only one side recognises is "claimed".
- **Relationships**: one per pair of people, with an informal line (friend, then lover, then enemy), each side's attitude and feelings over time, and periods of living together. Living together and neighbours are suggested from "lives in" links to buildings.
- **Roles**: doctor and patient, teacher and student, colleague... each side sees its own word.

Starts can be "since the beginning", and ends "still existing", "unknown" or "no later than" a date.

## Places and territory

A place is only geography: a continent, a region, a river, a city. Countries, city-states, tribes and provinces are polities, and they sit on places through **coverages** rather than inside the place tree, so borders can change without moving any entry.

A coverage says that a holder covers a place on a **layer**, with a strength, from one date to another. The default layers are political control, claims, culture, religion, language, biome, life, resources, magic, organizations, danger and knowledge, each with its own strengths (control: direct, through a subject, occupied, contested, nominal). A coverage can carry a share in percent, a certainty (certain, claimed, believed, disputed) and a note.

- A place with nothing of its own on a layer shows what covers the place around it (Paris shows the Kingdom of France through France), except on claims, resources and organizations.
- A coverage can cover only a **part** of a place, such as Royal Hungary from 1541 to 1699. A part has a name but no page until "Make it a place" turns it into a place inside the first one, taking its coverages along.
- Problems are warnings, never refusals: shares above 100%, two direct rulers over the same area at once, a coverage outside the holder's lifetime, or a holder of a type the layer does not expect.

Worlds made before this change are upgraded when they open: countries leave the place tree, and the places that were inside them get a control coverage instead.

## Dates

Every moment is stored as seconds since 1 January of year 0 of the world's standard calendar. Years are astronomical: year 0 exists and `-400` is 401 BC. Fixture and input text accepts:

| Text                               | Meaning                                |
| ---------------------------------- | -------------------------------------- |
| `1574`                             | the year 1574                          |
| `1574-05-30`                       | a day                                  |
| `1574-01-01T10:30`                 | a minute                               |
| `-400` / `401 BC`                  | the same year                          |
| `c.1440`                           | circa                                  |
| `julian:1453-05-29`                | typed in the calendar with id `julian` |
| `1618..1648`, `1707..`, `..146 BC` | ranges, open on either side            |

Calendars can define their own weekdays, months (in days or weeks), year 0 and leap-year rules (for example Gregorian: every 4 years, not every 100, every 400).

## Earth test world

| Level        | Scope      | Range               | Status |
| ------------ | ---------- | ------------------- | ------ |
| 1-world      | Earth      | -400 to 1900        | done   |
| 2-europe     | Europe     | 1500 to 1700        | done   |
| 3-france     | France     | 1550 to 1600        | to do  |
| 4-paris      | Paris      | 1574 to 1575        | to do  |
| 5-notre-dame | Notre-Dame | 1 to 2 January 1574 | to do  |
