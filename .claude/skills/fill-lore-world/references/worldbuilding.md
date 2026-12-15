# Making the world credible

The app rewards a world where everything is **dated, linked and placed**. A credible world is one where each fact is explained by another: a border moved because of a war, a war started because of a claim, a claim exists because of a marriage.

## Work top-down, level by level

| Level folder               | Scope                         | Typical span     | Importance of what you add                             |
| -------------------------- | ----------------------------- | ---------------- | ------------------------------------------------------ |
| `1-world`                  | the whole world               | its full history | 7–10: empires, world religions, great wars, eras       |
| `2-<region>`               | a continent or a realm        | a few centuries  | 5–7: provinces, dukes, regional wars, local faiths     |
| `3-<city>`                 | one city and its land         | a few decades    | 3–5: districts, guilds, notable citizens, riots, fires |
| `4-<district or building>` | a quarter, a castle, a temple | a few years      | 2–4: buildings, rooms, servants, small events          |
| `5-<moment>`               | a scene                       | days or hours    | 1–3: who was in which room when                        |

Write a level completely (and make `check` pass) before going down. A lower level only adds detail inside places that already exist.

## Proportions for a first pass of level 1

Aim for roughly: 1 world place, 2–5 continents or seas, 10–30 regions and major rivers/mountains, 10–25 cities; 5–15 polities over time; 3–8 cultures, 1–3 religion families with 3–8 religions and faiths; 3–8 languages; 30–80 people (every ruler of every polity in a continuous chain, their spouses and heirs, a few prophets, mages, generals, scholars); 40–100 events (eras, foundings, wars with their battles, treaties, coronations, deaths of rulers, disasters, discoveries); 10–30 things and ideas (laws, artifacts, works, technologies).

## Checklist of interactions (each one makes a feature light up)

- Every **polity** has: a dated `capital`, a `government_type`, at least one dated `control` coverage, a continuous chain of **reigns** with no gaps (unless the gap is a story: an interregnum), members (its main culture with `primary`, its faith with `state faith`), and a founding event that `starts` it. If it ended, an event or a transition that ends it.
- Every **ruler** has: a reign, `calling-ruler` dated to the reign, a `titles` value (a `title` entry) dated to the reign, a `house` (a `kind-family` group), parents and children in relations, a death event if they died notably.
- Every **war** has: two sides, participants with sides, battles as sub-events (`parent`), a treaty or an end event related with `ended`, and **coverages changed by it** carrying `"event"`.
- Every **city** has: form, size (dated if it grew), functions, map tier, shape, marker, a population (dated), a founding event, the culture and religion it shows through coverages (inherited from the region unless it differs).
- Every **faith** has: its place in the tree (family → religion → faith via `parents`), doctrines and tenets picks, a `religion` coverage where it is practised, a founder or prophet and the founding event, holy sites (`holy_site_of` relations or `holy_to` fields), and schisms as transitions (`breakaway`).
- Every **culture** has: `kind-culture`, an ethos and traditions, a language (`group_language`), and a `culture` coverage.
- Every **important person** has: callings, notability, estate, 1–3 personality traits, a few skills, where they were born (`born_in`), where they lived (`lives_in`), who they served, loved, fought; the events they took part in.
- **Things**: who made them (`created` relation or event `things` with role created), who owns them when (`owns`, dated), where they are.
- **Species, fauna, flora, resources, magic**: `life`, `resources` and `magic` coverages on the places where they are found.

## Credibility rules

- **Causality**: before writing an event, know why it happened and what it changed. Link it (`caused`, `led_to`, `answered`, `ended`) and tie the changes (`event` key on coverages, reigns, picks; `starts`/`ends`).
- **Geography drives history**: cities on rivers, coasts and crossroads; borders on rivers and mountains; trade along routes; wars over fertile land, passes, ports and resources.
- **Demography**: dates of birth make sense (parents 16–45 at a child's birth, rulers die and are succeeded, long-lived beings are marked ageless/divine). Populations grow slowly, drop after wars, plagues and famines.
- **Consistency over time**: names change (aliases with dates), capitals move, faiths split, borders shift. A world where nothing changes in 1,000 years is not credible.
- **Uneven detail is fine**: well documented capitals, obscure frontiers. Use `status: "draft"` or `certainty: "believed"` / `"disputed"` on coverages for what is uncertain in-world, and the `secrecy`/`certainty` banks on events.
- **Names**: one coherent naming style per culture (sounds, endings), different between cultures. Keep keys in plain ASCII.
- **Summaries** are one sentence, concrete, in the present tense for things and past tense for events. **Bodies** of important entries are 2–5 short paragraphs that link at least 3 other entries.
- Do not leave orphans: every entry should be linked from at least one other (a parent place, a relation, a field, an event, a member list).

## Before you hand over

- `pnpm world check` says **No problems found** (or you explain each warning left).
- Open the app at three dates (early, middle, late) and look at: the world's place page (coverages), a polity page (rulers, members, subjects), a person page (family, profile), a war (sides, what changed). Fix what looks empty.
- Tell the user what you invented beyond their brief, so they can veto it.
