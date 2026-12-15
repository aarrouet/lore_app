---
name: fill-lore-world
description: Fill the lore app with a new world as data (places, polities, people, groups, faiths, events, maps, timeline, relations) by writing a fixture folder of JSON files, checking it and importing it. Use when asked to create, fill, extend or import a world, its lore or its entries. Never changes the app's code.
---

# Fill a lore world

You write a world for the lore app as **data only**: a folder of JSON files that the app loads. You never edit code in `packages/`. If something cannot be expressed in the files, write it into an entry's `body` or `summary` and tell the user it can be set later in the app.

## Files in this skill

| File                                                                                                       | When to read it                                                                                                        |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `references/file-formats.md`                                                                               | **Before writing any file.** Every file kind, every key, with examples.                                                |
| `references/catalog.md`                                                                                    | Entry types, fields, relation kinds, territory layers and strengths, word lists, presets. Search it, do not guess ids. |
| `references/blocks-person.md`, `blocks-place.md`, `blocks-group.md`, `blocks-polity.md`, `blocks-event.md` | Every block id (traits, forms, kinds, laws, tenets...) by slot. Search them with `grep`.                               |
| `references/worldbuilding.md`                                                                              | How to make the world credible, and the order to build it in.                                                          |
| `example/`                                                                                                 | A small complete world (Orrun) that uses every file kind and passes the checks. Copy its patterns.                     |

The catalogs are generated from the code with `pnpm world catalog`; if the app changed, run it again before you start.

## Commands (run from the repository root)

```sh
pnpm install                                   # once
pnpm world new world-data/<slug> "<World name>" # start a folder with empty files
pnpm world check world-data/<slug>             # load + every consistency check; run after EVERY batch
pnpm world import world-data/<slug> --replace  # put it in the app (worlds/ folder)
pnpm world build world-data/<slug>             # or: write exports/<slug>.lore.json for the app's Import button
pnpm dev                                       # open http://localhost:5173 to look at it
```

`check` prints `ERROR` when the folder does not load (bad id, unknown key, broken date, a link to a key that does not exist): fix it before anything else. It then lists **warnings** (someone acting before they are born, two direct rulers of one place, a trait conflict...). Fix all of them unless the user wants the contradiction on purpose (then say why in a `note`).

## The procedure

1. **Agree on the frame with the user** if they have not given it: the world's name, its time span, its calendar (Gregorian or its own), the scale (one continent? one city?), the tone, and which zoom levels to write (see levels below). Do not invent their core canon without asking; fill the gaps around it.
2. `pnpm world new world-data/<slug> "<Name>"`. Edit `world.json`: name, `levels`, calendars.
3. Build in this order, one level at a time, running `pnpm world check` after each step:
   1. **Calendar and eras**: `world.json`, then eras in `events.json`.
   2. **Geography**: the place tree (`places.json`) from world to regions to cities, each with a form, a map tier and a shape (`places.blocks.json`).
   3. **Peoples and beliefs**: species and fauna (`life.json`), languages (`ideas.json`), cultures and faiths (`groups.json`, kinds in `groups.blocks.json`), religion family → religion → faith.
   4. **Polities**: countries, city-states, tribes, provinces (`polities.json`), their government types (`ideas.json`), laws (`polities.blocks.json`), and **coverages** saying what land each controls when (`coverages.json`). Also culture, religion, language, life, magic and danger coverages.
   5. **People**: rulers first, then their families, then everyone else (`people.json`, `people.blocks.json`); family and bonds in `relations.json`.
   6. **Governance**: reigns, offices, members and vassals (`governance.json`).
   7. **Events**: big ones first (wars, foundings, treaties), then the battles and smaller events inside them (`events.json`, kinds in `events.blocks.json`). Link them to the changes they explain (`event` keys, `starts`, `ends`) and to each other (`relations.json`: caused, led_to, ended).
   8. **Transitions**: when polities or faiths split, merge or succeed each other (`transitions.json`).
   9. **Things and research tags**: artifacts, laws, works (`things.json`, `ideas.json`), and research tags (`research.json`).
4. Then go down one level (region, city, district, building, room) and repeat with more detail and lower importance.
5. Run `pnpm world check` until it says **No problems found**, then `pnpm world import ... --replace`, start `pnpm dev`, and look at a few pages at different dates.
6. Commit the folder (`world-data/<slug>/`) to git: it is the source of truth; the app's database can always be rebuilt from it.

## Rules that the checks enforce (learn them, they save time)

- **Keys** are lowercase words with dashes (`house-varrow`), unique across the whole world. Every link uses the key.
- **Every entry needs a start date** in `time` (except notes and story arcs). A person is `"birth..death"`, a living one `"birth.."`. Things that always existed get a very early start (`"-20000.."`).
- **Dates**: `1130`, `1130-09-01`, `c.1130`, `-400` (= 401 BC), `julian:1453-05-29` (another calendar's id), ranges `a..b`, `a..` (still going). **An end is inclusive**: `..1130` lasts until the end of 1130. When one holder hands over to another on an exclusive layer, end the first the day before (`..1130-08-30`, then `1130-09-01..`). Months and days must exist in the calendar.
- **Places are only geography.** Countries are polities and sit on places through `control` coverages, never as parents of places. Places nest in places (`parents`); faiths in religions; nothing else uses `parents`.
- **Form, kind and nature are picks**, not types: a city is a `place` + `form-settlement`; a dynasty is a `group` + `kind-family`; a god is a `person` + `nature-divine`; a battle is an `event` + `evkind-conflict` + `evsub-battle`.
- **Fields** must exist for that type (see catalog), `entry` fields must point to the right type (Capital → a place, Titles → a title), `choice` fields must use one of the listed words exactly.
- **One-choice slots** hold one block at a time: to change it, date the picks (`"time": "412..700"` then `"700.."`). Respect the soft limits (3 personality traits) and the conflicts listed in the block catalogs.
- **Layers and strengths** must match (see catalog): `control` uses `direct / through a subject / occupied / contested / nominal`; a claim is the `claims` layer, not a control strength. Two `direct` controls of the same place at the same time is a warning: use `through a subject` for the overlord of a vassal.
- Participants must exist during the event; a sub-event must sit inside its parent's dates; members, reigns and offices must sit inside both lifetimes.

## Making the app's features work together

- **Maps**: every place gets `map-tier-*` (world, continent, region, locality, settlement, district, site, room) and a `shape-*` (area, line, point). Cities get a `marker-*`. The tree of places is the zoom: world → region → city → district → building → room.
- **Timeline / year slider**: everything dated. Borders move through dated coverages, capitals through dated `capital` values, names through dated `aliases`, rulers through reigns. Give each event an `importance` (1–10): the world chronology shows high importance, a city's chronology shows its small events too.
- **Relationship graph**: people's `relations.json` (parent_of, spouse_of, friend_of, rival_of, enemy_of, lover_of, mentor_of, serves...), plus memberships and offices in `governance.json`.
- **Filtering**: lists filter by tags, by research tags, and by bank picks, so put real picks on people (callings, traits, estate, notability), places (functions, terrain) and groups (kind, purposes). Use entry `tags` for your own labels (`"tags": ["main-cast"]`).
- **Wiki pages**: `summary` is one line; `body` is the page, paragraphs separated by a blank line, links written `[[key]]` or `[[key|shown text]]`. Link generously.

## When you report back

Give the user: the counts that `pnpm world check` prints, that it found no problems (or the warnings you left on purpose and why), how to open it (`pnpm world import world-data/<slug> --replace`, then `pnpm dev`), and the questions about canon you could not decide.
