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

Lists nest entries under their parents in collapsible sections: Earth, then Europe, then France, then Paris; religion families, then religions, then faiths; parent groups, then the groups inside. "All entries" has one section per type. Untick "Nested by parent" for the flat, paged list. Tick "Show linked entries" and each entry gets a "Linked entries" section with everything its page links to (its parts and parents, members, rulers, office holders, field values, relations, mentions, land), sorted into People, Places, Groups and the other types; each linked entry opens the same way. Both choices stay from one list to the next. In the sidebar, religions sit under Group, inside its Faith kind.

Inside a parent, entries of different kinds get their own collapsible sections: a place's insides by form (Landforms, Settlements, Structures), then by the kind of that form (Mountains and Regions among Landforms, water types among Waterbodies, sizes among Settlements); groups by kind, then subtype (religion families, religions and faiths under Faith); events by kind, then subkind (Conflict, then Battles and Sieges); people by nature, then calling (see `KIND_PATHS` in core). A level where everything is of one kind adds no section.

**Research tags** tag an entry with any other entry, optionally dated: Catherine de' Medici with Paris, 1533..1589. An entry's page lists its tags and, below them, the tags that follow from its links (memberships, offices, reigns, entry fields such as Place of death, where its events happened, the events it took part in, an event's other places, land it covers or holds, and relations such as born in, lives in and member of). On a list, "Filter by tag" keeps the entries inside a chosen entry or tagged with anything inside it, at the date shown: a filter on Europe finds Catherine through Paris and France, a filter on the Kingdom of France finds her while the kingdom rules Paris, a filter on India finds Akbar through the Mughal Empire that rules it, and a filter on a dynasty finds the members of its branches. With several tags, any one of them will do. "Title contains" narrows the list by words in the title.

## Writing a world as files

A whole world can be written as a folder of JSON files (the same format as the Earth test world) and loaded into the app:

```sh
pnpm world new world-data/my-world "My world"   # start a folder
pnpm world check world-data/my-world            # load it and list every problem
pnpm world import world-data/my-world --replace # create it in worlds/ (or `build` for an .lore.json to import)
pnpm world catalog                              # regenerate the lists of valid ids
```

The `fill-lore-world` skill in `.claude/skills/` explains every file to Claude, with a small example world (Orrun) that uses every feature.

## People

A person's page has its own sections:

- **Family**: parents (biological, adoptive, raised by, guardian, step or created; legitimacy over time; an optional separation such as "given up in 1191"; known, secret, believed or rumoured), children grouped by the other parent, and siblings, grandparents, aunts, cousins, in-laws and step-relatives worked out from those links. "Show what the world believes" swaps secret parents for believed ones. Relatives can be hidden from a page or pinned to add feelings and notes.
- **Partners**: betrothed, married, consort... as phases over time; a partner's death ends it and the survivor shows as widowed; a link only one side recognises is "claimed".
- **Relationships**: one per pair of people, with an informal line (friend, then lover, then enemy), each side's attitude and feelings over time, and periods of living together. Living together and neighbours are suggested from "lives in" links to buildings.
- **Roles**: doctor and patient, teacher and student, colleague... each side sees its own word.

Starts can be "since the beginning", and ends "still existing", "unknown" or "no later than" a date.

## Places and territory

A place is only geography: a continent, a region, a river, a city. Countries, city-states, tribes and provinces are polities, and they sit on places through **coverages** rather than inside the place tree, so borders can change without moving any entry.

A coverage says that a holder covers a place on a **layer**, with a strength, from one date to another. The default layers are political control, claims, culture, religion, language, biome, life, resources, magic, organizations, landholdings, danger and knowledge, each with its own strengths (control: direct, through a subject, occupied, contested, nominal). A coverage can carry a share in percent, a certainty (certain, claimed, believed, disputed) and a note.

- A place with nothing of its own on a layer shows what covers the place around it (Paris shows the Kingdom of France through France), except on claims, resources and organizations.
- A coverage can cover only a **part** of a place, such as Royal Hungary from 1541 to 1699. A part has a name but no page until "Make it a place" turns it into a place inside the first one, taking its coverages along.
- Problems are warnings, never refusals: shares above 100%, two direct rulers over the same area at once, a coverage outside the holder's lifetime, or a holder of a type the layer does not expect.

Worlds made before this change are upgraded when they open: countries leave the place tree, and the places that were inside them get a control coverage instead.

## Polities

A polity page (a country, a city-state, a tribe, a province) has three more sections:

- **Rulership**: the ruler at the date shown, with their title and how they came to power (inheritance, election, conquest, appointment, usurpation, regency). Co-rulers share one reign. Offices list council seats and court positions with their holders, such as Richelieu as chief minister of France.
- **Members**: cultures, faiths, estates, organizations, species and people, each with a dated standing. Suggested standings depend on the kind of member (a culture is primary, accepted, tolerated, marginalised or persecuted; a faith is the state faith, tolerated, restricted or banned), and any other word works too. A culture or faith also shows where it lives on the polity's territory.
- **Overlords and subjects**: dated links such as vassal, tributary, protectorate, personal union, colony, puppet, or member of a confederation or an empire, with an obligation (low, normal, high) and terms. The direct control of a subject counts as land held through subjects for its overlord. The section also lists land the polity has lost.

Factions are groups of the Faction kind, with fields for the polity they work within, their goal, leader, target and result. A person, a family, a culture or a faith lists the reigns, offices and standings it holds.

Warnings, never refusals: two reigns of one polity at once, a reign or standing outside someone's lifetime, a polity that ends up as its own overlord, or a culture or faith with a standing in a polity where it covers no place. Older worlds are upgraded when they open: "ruler of" relations become reigns, and a polity that "controls" another becomes its overlord.

## Blocks: traditions, tenets, laws and traits

Traditions, tenets, doctrines, laws, personality traits and government options all work the same way: a **block** picked into a **slot**. A culture has an ethos, a martial custom, traditions and norms; a faith has tenets, doctrines, virtues and sins; a polity has laws; a person has traits; a government type has its family, how the ruler is chosen and its power structure. Each pick is dated, so "monogamous until 1310, then polygamous" is two picks.

- Every new world starts with a library of about 250 blocks in original words, and 10 presets such as "Feudal monarchy" or "Mystery cult". The **Block library** page lists them with how often each is used; rename, reword, hide or delete any of them, or write your own.
- On an entry's page, "+ Pick" opens cards that say what each block means, what it needs and what it conflicts with. "Fill from a preset" fills several slots at once, "Copy from…" starts a new faith or culture from another one, and "Compare with…" shows two entries side by side, slot by slot.
- Warnings, never refusals: two picks at once in a one-choice slot, more than the usual number (five traditions, three tenets), two blocks that conflict (Brave and Craven), and a need that is not met, such as Seafarers on a culture that covers no island or sea.

## People banks: nature, callings and traits

A person's **Profile** works like a Crusader Kings character sheet, built on blocks:

- **Nature**, exactly one at a time: Mortal (the default), Ageless, Divine, Spirit, Undead, Created, Collective or Legendary. It is dated, so a mortal turned in 1640 is "Mortal until 1640, then Undead" on one page.
- **Callings**, any number, each dated: Ruler, Noble or courtier, Clergy, Practitioner of magic, Warrior or commander, Scholar or artisan, Merchant, Agent or outlaw, Explorer, Worker and Game role. The header reads "Person · Undead · Clergy, Ruler".
- About **fifty banks in seven families**: Standing (notability, estate, legal status, wealth, upbringing, origin, life archetype), Mind (personality, core values, moral code, devotion, political leaning, vices, fears, mental state), Body (inborn traits, build, height, eyes, hair, skin, voice, marks, health, cause of death), Skill (education, skills, fighting style, fields of study, trades, lifestyle), Supernatural (magic aptitude, source of power, blessings and curses, afflictions, vulnerabilities), Renown (epithet, reputation, honours, secrets, ambitions) and Calling banks (noble rank, court offices, clergy rank, vows, power tier, disciplines, military rank, trade goods, guild grade, crimes, role in play).
- **Banks open with their nature or calling**: divine domains only for the Divine, clergy ranks and vows only for Clergy. Empty banks fold into an "Add:" row so a farmer's page stays short. Natures and callings also open their own facts in the edit form (Turned by for the Undead, Faith served for Clergy, Employer for Workers).
- **Levels** on a pick: a skill's tier (novice to legendary), education 1 to 4, a trade's grade, core values ranked first to third, an ambition's status (pursuing, achieved, failed, abandoned).
- **Author only** banks (life archetype, role in play) are marked as writer's notes.
- In the library, an option can be **defined by** an entry (a faith's own clergy ranks, a polity's court offices); the chooser names it and lists it after the world-wide options. Options **suggested** by what a person holds (Sunlight for the Undead) come first.
- Eight person **presets** such as Village healer, Exiled prince, Court mage or Vampire lord.
- Warnings, never refusals: a bank picked while the person lacked its nature or calling, a need that is not met (Archmage-class without the Mage calling), conflicts across banks (Royalty and Enslaved, a vow of poverty and great wealth), a pick dated outside the person's life, a Ruler with no reign or office, a vow of celibacy with a spouse.
- **Filter by bank** on any list: every chip links to everyone holding it, and filters combine (Clergy and Celibacy), at the date shown. Mortal counts for people with no nature picked.

Older worlds get the banks when they open: the old traits move into their families, gods become Divine, and the old "Cause of death" field becomes a pick.

## Fields that link to entries

Each entry field takes its own kind of entry: Languages spoken a Language, Place of death a Place, Titles a Title or office, Occupation an Occupation, House a Group of the Family kind, Faith served a Religion (see `FIELD_TARGETS` in core). The picker lists what fits as soon as it opens, the server refuses anything else, and when nothing matches it offers to make the entry from what was typed ("+ New language “Tuscan”"). Some fields prefer a narrower match: Burial place offers burial grounds (places with the Burial function), Capital settlements, Deity honoured Divine people; tick "Show all places" to choose from every place. Titles and occupations written as text in older worlds become Title and Occupation entries. Climate and Passability by season are dropdowns; a value already written is kept as one of the choices.

**Importance** runs on ten levels, for every entry: Insignificant, Personal, Circle (a few people: a household, a band of friends, a class), Community (a school, a neighbourhood, a garrison), Local, Regional, Realm, Continental, World and Cosmic. The Notability bank of people and places and the Reach bank of groups use the same ten levels. Older worlds and exports with 1 to 5 stars are converted: 1 becomes Personal, 2 Community, 3 Local, 4 Realm and 5 World.

## Events: kinds, participants and consequences

Every event is an Event with a **kind** and a **subkind**: Conflict (war, battle, siege, raid...), Politics (coronation, coup, treaty, law...), Faith (schism, council, revelation...), Discovery, Culture, Economy, Disaster, Founding, Migration, Life, Supernatural and Revolution. The old War, Battle and Treaty types are converted when a world opens (a Battle becomes Conflict, Battle) and still work as shorthands; other events get the kind their title gives away ("Battle of", "Siege of", "Treaty of", "Founding of", "Death of"), once. A new event with no kind chosen gets one the same way. Eras stay their own type.

- Shared banks: shape (moment, span, recurring, process), certainty, secrecy, causes, outcome, toll, impact, remembrance, commemoration, tone and role in play (author only). Each kind opens its own: casus belli, theatre, tactics, result and forces for conflicts; legitimacy, treaty terms and vote or acclaim for politics; field and spread for discoveries; manner of death for life events, and so on.
- Fields by kind: Casualties, Victor, Founded, Discovered or invented, Law enacted, Work created, and Recurs for recurring events. Fourteen presets, from Pitched battle and Siege to Royal wedding and Peasant revolt.
- **Participants** each have a role (suggested by kind: commander, signatory, martyr...), an optional **side** and what came of it for them. Sides are named on the event, each with its result and forces. An event also lists its **other places** (theatre, origin, destination, route, founded, destroyed) and the **things and ideas** it created, destroyed, stole, found or enacted. Old "took part in" relations become participants.
- Events link to each other with "caused", "led to", "answered", "ended" and "commemorates", besides "part of".
- **What changed**: an event can explain any dated change already in the world (a coverage, a reign, an office, a membership, a pick, an entry's start or end). The change keeps its own date; the event page lists them and offers the changes dated near it.
- Warnings, never refusals: a participant not alive at the time, an event outside its parent, a main place that does not exist yet, a treaty with fewer than two signatories or sides, a Death that does not end the person's life, a Founding that does not start what it founded, and a change dated away from its event.
- People and other entries list the events they took part in, oldest first, with their role and side.

## Groups: kinds, purposes and landholdings

Every group is a Group with a **kind**: Family, Faith, Culture, Social class, Order, Guild or company, Institution, Faction, Military force, Secret society or Band. Purposes (rule, worship, learning, magic, trade, craft, war, law, care, crime, exploration, art, kinship) say what it is for. The old Dynasty, Culture, Estate, Faction and Organization types are converted when a world opens (a Dynasty becomes a Family, an Estate a Social class); their ids still work as shorthands. Religions, religion families and faiths keep their own types for the faith tree and count as the Faith kind.

- Shared banks for every group: size, reach, legal standing, public face, condition, leadership, hierarchy, decisions, how one joins and leaves, who may join, loyalty, cohesion, wealth, income, secrets (author only) and reputation.
- Each kind opens its own banks (inheritance and marriage for families, vows and initiation for orders, privileges for guilds, methods for factions, arm and recruitment for armies, cells for secret societies) and each purpose its own (studies, magic arts, trade goods, crafts, war style).
- Eleven presets, from Royal dynasty and Merchant guild to Mage college and Adventuring party.
- A group page has **Offices** and **Members**, with ranks suggested by its kind (Apprentice, Journeyman, Master for a guild). Its members are people, other groups, faiths and species. A group can sit inside a parent group.

**Landholdings** are a coverage layer for groups and people that hold land inside a polity without being the polity. Each holding has a tenure (free use, owned outright, endowment, fief, charter, grant, concession, lease, pledge, stewardship, shared use, occupied) and its own **terms** from a bank in six families: Rule (its own laws, low and high justice, immunity, sanctuary), Money (tax exemption, tolls, rent, tribute, coinage, markets), Arms (fortify, garrison, troops owed), Use (sell, bequeath, sublet, build, mine, farm, hunt), Limits (revocable, for life, reverts, inspected, public access) and Faith (own worship, pilgrims, burial, consecrated). The same group can hold one quarter by charter with its own laws and another on a lease paying rent. Warnings: a term the tenure rules out (a lease that may be sold) and a holding on land no polity rules.

## Natures and forms replace the old subtypes

Person and Place have no subtypes any more: a Deity is a Person of the Divine nature, a City a Place of the Settlement form. Worlds that still have the old types (Character, Deity, World, Continent, Region, Island, Sea, River, Mountains, Forest, Desert, City, Village, District, Street, Building, Floor, Room, Landmark, Ruin) are converted when they open: each entry becomes a Person or Place with the matching picks (an Island gets a coast, Mountains the mountain terrain, a Ruin the ruined condition), and fields and types made under the old types move up. The old ids still work as shorthands, in `?type=city` lists, filters, fixtures and the API. The sidebar lists people by nature and places by form under Person and Place.

## Place banks: form, functions and features

Places get the same kind of **Profile** as people:

- **Form**, one at a time and dated: Landform (the default), Waterbody, Underground, Settlement, District, Structure, Room, Route, Mobile or Otherworldly. A ruin is not a form but a **Condition**, so a ruined castle stays a Structure with its history.
- **Functions**, any number, each dated: Seat of power, Holy site, Fortification, Market and trade, Port, Production, Dwelling, Learning and culture, Magic site, Justice and confinement, Burial and memory, Hospitality and leisure, Lair or hideout and Game role. A cathedral that became a fortress, then a museum, is one Structure with three dated functions.
- About **65 banks in 9 families**: Standing, Land and nature, Built form, Life, Supernatural, Renown, Function banks (kind of seat, holy site rank, port class, goods traded, which share the merchants' trade goods...) and **Map presence** (map tier, marker icon, label priority, shape).
- A new place **picks its form** in the new-entry form, and the form brings its map tier and shape (a Settlement is drawn as a point at settlement tier); change any of them on the page. "Make it a place" on a part of a map asks for a form too.
- Climate, terrain, seasons, hazards, fertility, order, local laws and magic intensity **flow down the tree**: a village shows its valley's climate, dashed, until it picks its own. Condition and the rest do not.
- Forms and functions open their banks (Water type for Waterbodies, Port class for Ports) and their facts (Founded by, Built by, Position for Mobile places, Holy to for Holy sites).
- Warnings, never refusals: a place inside the wrong kind of parent (a Room directly in a region), a Port with no sea, lake, river or coast around it, a sealed or abandoned place with a Dwelling, Cliff-carved without mountains or hills.
- Six place presets: Border fortress town, Pirate cove, Dwarven hold, Cathedral city, Roadside inn, Haunted ruin.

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
