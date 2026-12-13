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

## Polities

A polity page (a country, a city-state, a tribe, a province) has three more sections:

- **Rulership**: the ruler at the date shown, with their title and how they came to power (inheritance, election, conquest, appointment, usurpation, regency). Co-rulers share one reign. Offices list council seats and court positions with their holders, such as Richelieu as chief minister of France.
- **Members**: cultures, faiths, estates, organizations, species and people, each with a dated standing. Suggested standings depend on the kind of member (a culture is primary, accepted, tolerated, marginalised or persecuted; a faith is the state faith, tolerated, restricted or banned), and any other word works too. A culture or faith also shows where it lives on the polity's territory.
- **Overlords and subjects**: dated links such as vassal, tributary, protectorate, personal union, colony, puppet, or member of a confederation or an empire, with an obligation (low, normal, high) and terms. The direct control of a subject counts as land held through subjects for its overlord. The section also lists land the polity has lost.

Factions are groups with fields for the polity they work within, their goal, leader, target and result. A person, a dynasty, a culture or a faith lists the reigns, offices and standings it holds.

Warnings, never refusals: two reigns of one polity at once, a reign or standing outside someone's lifetime, a polity that ends up as its own overlord, or a culture or faith with a standing in a polity where it covers no place. Older worlds are upgraded when they open: "ruler of" relations become reigns, and a polity that "controls" another becomes its overlord.

## Blocks: traditions, tenets, laws and traits

Traditions, tenets, doctrines, laws, personality traits and government options all work the same way: a **block** picked into a **slot**. A culture has an ethos, a martial custom, traditions and norms; a faith has tenets, doctrines, virtues and sins; a polity has laws; a person has traits; a government type has its family, how the ruler is chosen and its power structure. Each pick is dated, so "monogamous until 1310, then polygamous" is two picks.

- Every new world starts with a library of about 250 blocks in original words, and 10 presets such as "Feudal monarchy" or "Mystery cult". The **Block library** page lists them with how often each is used; rename, reword, hide or delete any of them, or write your own.
- On an entry's page, "+ Pick" opens cards that say what each block means, what it needs and what it conflicts with. "Fill from a preset" fills several slots at once, "Copy from…" starts a new faith or culture from another one, and "Compare with…" shows two entries side by side, slot by slot.
- Warnings, never refusals: two picks at once in a one-choice slot, more than the usual number (five traditions, three tenets), two blocks that conflict (Brave and Craven), and a need that is not met, such as Seafarers on a culture that covers no island or sea.

## Religions: families, religions and faiths

Religions have three levels, as in Crusader Kings: a **religion family** (Abrahamic religions), a **religion** (Christianity) and a **faith** (Calvinism). Heresies and sects are faiths too. A faith sits inside its religion through "Part of" on its edit form, and that place can change with the date (the Waldensians join Protestantism in 1532).

- A faith **inherits** every slot it leaves empty from its religion, and a religion from its family: Calvinists get the Christian virtues without picking them again. Inherited picks show with a dashed border and "from Christianity". Picking something in the slot replaces them, even for a while (Methodists ordain women from 1956 and inherit "Male dominated" before).
- Faiths also have a **Governance** group: head of faith, clergy, organisation (bishops, synods, scholars, monastic communities, temple priesthoods...) and who makes the clergy.
- Schisms and reforms are **transitions**: a heresy or sect is a breakaway, a reformation a succession, a schism with no continuing side a split, a merger or absorption as for countries, and a new kind, **syncretism**, for a faith that blends others that carry on (Manichaeism, Cao Dai).
- Fields for the name of the faithful, the title of the head of faith, scriptures, deities and the afterlife, and a "holy site of" relation from a place to a faith.

The Earth test world has 28 religions in 7 families and 83 faiths, at least four religions at every date from 1000 BC to today, every slot filled, and 92 dated transitions from the Israelite religion to Pentecostalism.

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
