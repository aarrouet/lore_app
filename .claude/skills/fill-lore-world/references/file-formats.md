# File formats of a world folder

```
world-data/<slug>/
  world.json            name, levels, calendars
  1-world/              level 1 (broadest); each level is a folder listed in world.json
    places.json         entry files: any name, each a list of entries
    polities.json
    groups.json
    people.json
    ideas.json  things.json  life.json  events.json  ...
    places.blocks.json  any file ending in .blocks.json: picks
    relations.json      any file ending in relations.json: relations
    coverages.json      any file ending in coverages.json: territory
    governance.json     any file ending in governance.json: reigns, members, offices, subjects
    transitions.json    any file ending in transitions.json
    research.json       any file ending in research.json: research tags
  2-<region>/           level 2: more detail; may link to keys of level 1
```

The **last word of the file name before `.json`** decides how the file is read: `blocks`, `relations`, `coverages`, `governance`, `transitions`, `research`. So `religions.coverages.json` is a coverages file, and any other name (`people.json`, `people-nobles.json`, `harrowgate.json`) is an entry file. Split big files freely as long as the last word stays right (`nobles.blocks.json` is a picks file).

Levels are loaded in order; a later level may refer to keys of an earlier one, never the reverse.

## world.json

```json
{
  "name": "Orrun",
  "levels": ["1-world", "2-arn"],
  "calendars": [{ "use": "gregorian-standard" }]
}
```

Exactly one calendar is standard. A world calendar of its own (see `example/world.json`):

```json
{
  "id": "ember-reckoning",
  "name": "Ember Reckoning",
  "isStandard": true,
  "epochDay": 0,
  "weekdays": ["Firstday", "Ashday", "Mirrorday", "Stillday", "Lastday"],
  "weekAnchor": { "day": 0, "weekday": 0 },
  "months": [
    { "name": "Kindle", "days": 30 },
    { "name": "Ash Days", "days": 5 }
  ],
  "leap": { "month": 1, "days": 1, "rules": [{ "every": 4, "isLeap": true }] }
}
```

`months` takes `days` or `weeks`. `leap.month` is 0-based. Leap rules: the last matching rule wins (Gregorian: every 4 yes, every 100 no, every 400 yes). Extra calendars (not standard) can be used in dates as `id:year-month-day`; their `epochDay` is the standard day on which their year 0 begins.

## Entries (any entry file)

```json
{
  "key": "aldric-varrow",
  "type": "person",
  "title": "Aldric Varrow",
  "summary": "First king of Orrun.",
  "importance": 8,
  "time": "478..561",
  "aliases": [{ "name": "Aldric the Kindler" }, { "name": "Prince Aldric", "time": "478..520" }],
  "tags": ["main-cast"],
  "status": "canon",
  "parents": [{ "key": "some-place", "time": "520.." }],
  "fields": {
    "gender": "Male",
    "house": { "entry": "house-varrow" },
    "titles": [{ "value": { "entry": "king-of-orrun" }, "time": "520..561" }]
  },
  "body": "Paragraph one with a [[harrowgate]] link.\n\nParagraph two, [[kingdom-of-orrun|his kingdom]]."
}
```

| key          | required                     | meaning                                                                           |
| ------------ | ---------------------------- | --------------------------------------------------------------------------------- |
| `key`        | yes                          | unique id, lowercase-with-dashes                                                  |
| `type`       | yes                          | from the types table in `catalog.md`                                              |
| `title`      | yes                          | display name                                                                      |
| `time`       | yes (except note, story-arc) | lifetime / existence; `start..end`, `start..`                                     |
| `summary`    |                              | one line, shown in lists, map pop-ups and the timeline                            |
| `importance` |                              | 1–10 (default 5). See catalog. Drives what the chronology shows at each zoom      |
| `aliases`    |                              | other names, optionally dated (a city renamed)                                    |
| `tags`       |                              | free labels for filtering                                                         |
| `status`     |                              | `idea`, `draft`, `canon` (default), `retconned`                                   |
| `parents`    |                              | places in places, faiths in religions, religions in families; dated if it changes |
| `fields`     |                              | infobox values; see the fields table in `catalog.md`                              |
| `body`       |                              | wiki page text                                                                    |

Events also take (and only events):

| key            | meaning                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| `location`     | key of the main place                                                                                                |
| `parent`       | key of the bigger event it belongs to (a battle in a war)                                                            |
| `participants` | `[{ "key", "role", "side"?, "outcome"? }]`; role suggestions per kind in the catalog                                 |
| `sides`        | `[{ "name", "result"?, "forces"? }]`; participants name their side; results: won, lost, draw, gained land, lost land |
| `places`       | other places: `[{ "key", "role" }]`, role theatre, origin, destination, route, founded, destroyed                    |
| `things`       | `[{ "key", "role" }]`, role created, destroyed, stolen, found, enacted                                               |
| `starts`       | keys of entries this event begins (a Founding starts its city; their `time` should start on the event's date)        |
| `ends`         | keys of entries this event ends (a Death ends the person)                                                            |
| `causes`       | keys of events that **this** event caused (same as relation `caused` from this event)                                |

## Picks (`*.blocks.json`)

```json
[
  { "entry": "harrowgate", "block": "form-settlement" },
  { "entry": "harrowgate", "block": "size-town", "time": "412..700" },
  { "entry": "harrowgate", "block": "size-city", "time": "700.." },
  { "entry": "ilsa-venn", "block": "skill-alchemy", "level": "Master" },
  {
    "entry": "kingdom-of-orrun",
    "block": "rl-enforced",
    "time": "900..",
    "event": "council-of-ash",
    "note": "After the council"
  },
  { "entry": "house-varrow", "preset": "royal-dynasty" }
]
```

`block` ids come from `blocks-*.md`; the slot is found from the block. `level` is one of the slot's levels, spelled as listed. `event` makes the pick show under "What changed" on that event. A `preset` picks several blocks at once (list in `catalog.md`).

What to pick for each kind of entry (minimum):

- **place**: `form-*` (default landform), `map-tier-*`, `shape-*`; settlements a `size-*`; plus functions (`function-port`...) and terrain/climate.
- **group**: `kind-*` (family, culture, faith, social class, order, guild, institution, faction, military, secret society, band) and `purpose-*`. Cultures: ethos, traditions, norms. Religions and faiths: theism, tenets, doctrines (faiths inherit what they leave empty).
- **polity**: laws (succession, authority...). Its government type is an `idea` of type `government` with `gov-*`/`sel-*`/`ps-*` picks or a government preset, linked by the polity field `government_type`.
- **person**: `nature-*` only if not mortal, `calling-*` (dated), `notability-*`, `estate-*`, up to 3 personality traits, skills with levels, plus anything that tells their story.
- **event**: `evkind-*` and an `evsub-*` (the subkind of that kind).

## Relations (`relations.json`)

```json
{ "kind": "parent_of", "from": "aldric-varrow", "to": "mirela-varrow" }
{ "kind": "spouse_of", "from": "a", "to": "b", "time": "540..561" }
{ "kind": "serves", "from": "ilsa-venn", "to": "kingdom-of-orrun", "role": "Court echo-singer", "time": "540.." }
{ "kind": "caused", "from": "treaty-of-harrowgate", "to": "night-of-lamps" }
```

Kinds are in `catalog.md` (read them as "from <kind> to"). `role` and `note` are free text. Person-to-person family and social kinds become the Family, Partners and Relationships sections.

## Coverages (`coverages.json`): who holds which land, on which layer, when

```json
{ "layer": "control", "place": "arn-valley", "holder": "kingdom-of-orrun", "strength": "direct", "time": "520..560" }
{ "layer": "control", "place": "arn-valley", "holder": "kingdom-of-orrun", "strength": "through a subject", "time": "561..1130-08-30" }
{ "layer": "claims", "place": "arn-valley", "holder": "kingdom-of-orrun", "strength": "claimed", "zone": "Lower Silverrun", "certainty": "disputed", "time": "1130-09-01.." }
{ "layer": "religion", "place": "orrun", "holder": "emberite-orthodoxy", "strength": "dominant", "share": 70, "time": "450.." }
{ "layer": "holdings", "place": "harrowgate", "holder": "lamplighters-guild", "strength": "charter", "zone": "Lamp Quarter", "event": "treaty-of-harrowgate", "time": "1130-09-01.." }
```

`zone` covers only a named part of the place. `share` is a percent (shares on one layer should not exceed 100). `certainty`: certain, claimed, believed, disputed. `event` links the change to an event. A place without its own coverage shows what covers its parent, so cover the biggest place that is true and only add coverages lower down where they differ.

## Governance (`governance.json`), one object per file

```json
{
  "reigns": [
    {
      "polity": "kingdom-of-orrun",
      "rulers": ["aldric-varrow"],
      "title": "King",
      "how": "conquest",
      "time": "520-06-01..561-11-02",
      "event": "crowning-of-aldric"
    }
  ],
  "members": [{ "polity": "kingdom-of-orrun", "member": "arnish", "standing": "primary", "time": "520.." }],
  "offices": [
    { "polity": "kingdom-of-orrun", "office": "Court echo-singer", "holder": "ilsa-venn", "time": "540.." }
  ],
  "subjects": [
    {
      "subject": "duchy-of-arn",
      "overlord": "kingdom-of-orrun",
      "kind": "vassal",
      "obligation": "high",
      "terms": "Levies",
      "time": "561..1124"
    }
  ]
}
```

- `reigns`: polities only; several rulers = co-rulers; `how` from the accession list.
- `members` and `offices` work for **polities and groups** (a guild's members, a church's offices). Member standings: see catalog (any word works).
- `subjects`: polity under polity; `kind` from the subject kinds list. No `event` here.
- All four take `time` and `note`; reigns, members and offices also take `event`.

## Transitions (`transitions.json`)

```json
{
  "kind": "succession",
  "date": "1130-09-01",
  "before": ["duchy-of-arn"],
  "after": ["arnish-league"],
  "event": "treaty-of-harrowgate",
  "note": "..."
}
```

Kinds: split (A → B + C, A ends), breakaway (A → A + B), absorption (A + B → A), merger (A + B → C), succession (A → B), partition, dissolution (A → nothing), syncretism (a faith blending others that carry on). End and start dates of the entries should match the transition date. An entry can begin from at most one transition and end in at most one.

## Research tags (`research.json`)

```json
{ "entry": "ilsa-venn", "tag": "glass-sea", "time": "505..540" }
```

Tags an entry with any other entry, so "Filter by tag" on the Glass Sea finds Ilsa. Links already imply many tags (memberships, offices, places of events, born in, lives in); add research tags only for what no link says.
