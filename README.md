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
