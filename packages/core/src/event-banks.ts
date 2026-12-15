/**
 * The event banks: an event's kind (exactly one: Conflict, Politics, Faith, Disaster...) and the
 * subkind it opens (a Battle, a Coronation, a Schism), the banks every event shares (shape,
 * certainty, cause, outcome, toll, remembrance...) and the banks each kind opens (a battle's
 * tactics, a treaty's terms, a plague's spread), the way a group has a kind and its banks.
 *
 * How far an event reaches is its importance, on the ten levels every entry uses.
 */
import type { Block, Preset, Slot } from "./blocks.js";
import type { FieldDef } from "./defaults.js";
import { group, names, slot } from "./banks-kit.js";

const E = ["event"];

export const EVENT_KINDS = {
  conflict: "evkind-conflict",
  politics: "evkind-politics",
  faith: "evkind-faith",
  discovery: "evkind-discovery",
  culture: "evkind-culture",
  economy: "evkind-economy",
  disaster: "evkind-disaster",
  founding: "evkind-founding",
  migration: "evkind-migration",
  life: "evkind-life",
  supernatural: "evkind-supernatural",
  revolution: "evkind-revolution",
} as const;

const K = EVENT_KINDS;

/** The shapes an event can have: one date, a span, a recurring rite, an umbrella over others. */
export const EVENT_SHAPES = {
  moment: "evshape-moment",
  span: "evshape-span",
  recurring: "evshape-recurring",
  process: "evshape-process",
} as const;

/** The subkind slot each kind opens. */
export const SUBKIND_SLOTS: Record<string, string> = Object.fromEntries(
  Object.entries(K).map(([name, kind]) => [kind, `event-sub-${name}`]),
);

/** Subkinds, by kind: [name, meaning]. Their ids are evsub- and the name ("evsub-civil-war"). */
const SUBKINDS: Record<keyof typeof K, [string, string][]> = {
  conflict: [
    ["War", "Fighting between powers, over months or years."],
    ["Civil war", "Fighting between parts of one realm."],
    ["Rebellion", "Subjects take up arms against their lord."],
    ["Campaign", "One season or march of a war."],
    ["Battle", "Two forces meet in the field."],
    ["Siege", "A force surrounds a stronghold to take it."],
    ["Naval battle", "Fleets meet at sea or on a river."],
    ["Raid", "A quick strike for plunder or terror."],
    ["Skirmish", "A small clash."],
    ["Duel", "Two champions fight."],
    ["Massacre", "The armed kill the unarmed."],
  ],
  politics: [
    ["Accession", "A ruler takes power."],
    ["Coronation", "A ruler is crowned or anointed."],
    ["Election", "A ruler or body is chosen by vote."],
    ["Coup", "Power taken by force from within."],
    ["Abdication", "A ruler gives up power."],
    ["Assassination", "A figure of power is murdered."],
    ["Treaty", "Powers agree terms in writing."],
    ["Alliance", "Powers bind themselves to each other."],
    ["Council or assembly", "The great meet to decide."],
    ["Law or decree", "A law is made or proclaimed."],
    ["Reform", "The way of ruling is changed."],
    ["Independence", "A land becomes its own master."],
    ["Annexation", "A land is taken into another."],
  ],
  faith: [
    ["Founding of a faith", "A new faith begins."],
    ["Revelation", "A truth is revealed to a prophet."],
    ["Schism", "A faith splits."],
    ["Church council", "The clergy meet to settle doctrine."],
    ["Holy war", "War fought in a faith's name."],
    ["Pilgrimage", "The faithful travel to a holy place."],
    ["Persecution", "A faith or its members are hunted."],
    ["Conversion", "A ruler or a people take a new faith."],
    ["Canonisation", "Someone is made a saint."],
    ["Reformation", "A faith is remade from within."],
  ],
  discovery: [
    ["Discovery", "Something is found or understood."],
    ["Invention", "Something new is made."],
    ["Expedition", "A journey to explore."],
    ["Voyage", "A journey by sea into the unknown."],
    ["First contact", "Two peoples meet for the first time."],
    ["Publication", "A work of knowledge is published."],
  ],
  culture: [
    ["Work created", "A book, painting, building or song is made."],
    ["Performance", "A play, a concert, a recital."],
    ["Festival", "A feast or celebration."],
    ["Games", "Contests, tournaments, races."],
    ["Movement", "A new style or school of thought spreads."],
    ["School founded", "A school, academy or workshop opens."],
  ],
  economy: [
    ["Trade route opened", "A new road or sea lane for trade."],
    ["Market or fair", "A market or fair is held or granted."],
    ["Boom", "Wealth grows fast."],
    ["Crash", "Banks fail, wealth vanishes."],
    ["Debasement", "The coin is made worth less."],
    ["Monopoly granted", "One holder alone may trade."],
    ["Strike", "Workers stop work."],
    ["Price shock", "Bread or another staple becomes dear."],
  ],
  disaster: [
    ["Earthquake", "The ground shakes."],
    ["Flood", "Water rises over the land."],
    ["Eruption", "A volcano erupts."],
    ["Storm", "Wind and rain destroy."],
    ["Drought", "No rain for a season or more."],
    ["Fire", "A great fire burns."],
    ["Epidemic", "A disease spreads."],
    ["Famine", "There is not enough food."],
    ["Magical cataclysm", "Magic goes wrong on a great scale."],
  ],
  founding: [
    ["Founding of a city", "A town or city is founded."],
    ["Founding of a building", "A castle, temple or bridge is built."],
    ["Founding of an institution", "A school, order or company is founded."],
    ["Founding of a colony", "Settlers found a colony far away."],
    ["Destruction", "A place is destroyed."],
    ["Abandonment", "A place is left empty."],
    ["Rebuilding", "A place is built again."],
  ],
  migration: [
    ["Migration", "A people moves."],
    ["Exodus", "A people leaves, all at once."],
    ["Invasion of a people", "A people moves in by force."],
    ["Colonisation", "Settlers take a land."],
    ["Deportation", "A people is moved by force."],
    ["Diaspora", "A people scatters."],
  ],
  life: [
    ["Birth", "Someone is born."],
    ["Coming of age", "Someone comes of age."],
    ["Marriage", "Two people marry."],
    ["Death", "Someone dies."],
    ["Funeral", "Someone is buried or burned."],
    ["Exile", "Someone is sent away."],
    ["Retirement", "Someone withdraws from public life."],
  ],
  supernatural: [
    ["Prophecy", "The future is foretold."],
    ["Miracle", "The impossible happens."],
    ["Divine intervention", "A god acts in the world."],
    ["Summoning", "Something is called from beyond."],
    ["Curse", "A curse is laid."],
    ["Portal", "A way to another plane opens."],
    ["Apparition", "A spirit or vision appears."],
  ],
  revolution: [
    ["Revolt", "The people rise against their rulers."],
    ["Revolution", "The order of things is overturned."],
    ["Uprising", "A city or region rises."],
    ["Secession", "A land breaks away."],
    ["Restoration", "An old ruler or order returns."],
  ],
};

/** A subkind's block id: "evsub-" and its name ("evsub-naval-battle"). */
export const subkindId = (name: string): string =>
  `evsub-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")}`;

/** Each subkind's kind, by subkind id. */
export const SUBKIND_KIND: Record<string, string> = Object.fromEntries(
  Object.entries(SUBKINDS).flatMap(([k, items]) =>
    items.map(([name]) => [subkindId(name), K[k as keyof typeof K]]),
  ),
);

/** Roles offered for a participant, by kind; any other word works. */
export const EVENT_ROLES: Record<string, readonly string[]> = {
  [K.conflict]: ["commander", "combatant", "ally", "mercenary", "casualty", "victim", "prisoner", "deserter"],
  [K.politics]: ["ruler crowned", "candidate", "signatory", "mediator", "plotter", "victim", "witness"],
  [K.faith]: ["founder", "prophet", "council member", "pilgrim", "martyr", "heretic"],
  [K.discovery]: ["discoverer", "inventor", "patron", "crew", "rival"],
  [K.life]: ["the person", "spouse", "heir", "mourner", "officiant"],
  [K.founding]: ["founder", "builder", "settler", "destroyer"],
  [K.revolution]: ["leader", "rebel", "loyalist", "victim"],
};
/** Roles any event offers. */
export const COMMON_EVENT_ROLES = ["instigator", "host", "beneficiary", "witness", "chronicler"];

/** Roles of an event's places, besides its main place. */
export const EVENT_PLACE_ROLES = ["theatre", "origin", "destination", "route", "founded", "destroyed"];

/** What an event did to a thing or an idea. */
export const EVENT_THING_ROLES = ["created", "destroyed", "stolen", "found", "enacted"];

/** A side's result, offered when naming sides; any other word works. */
export const SIDE_RESULTS = ["won", "lost", "draw", "gained land", "lost land"];

export const EVENT_SLOTS: readonly Slot[] = [
  slot(800, "event-kind", "Kind", E, "Kind", "one"),
  ...Object.entries(K).map(([name, kind], i) =>
    slot(801 + i, `event-sub-${name}`, "Subkind", E, "Kind", "one", { when: [kind] }),
  ),
  // Shared banks
  slot(820, "event-shape", "Shape", E, "Shape and truth", "one", { default: EVENT_SHAPES.moment }),
  slot(821, "event-certainty", "Certainty", E, "Shape and truth", "one"),
  slot(822, "event-secrecy", "Secrecy", E, "Shape and truth", "one"),
  slot(830, "event-cause", "Causes", E, "Causes and results", "many", { softLimit: 3 }),
  slot(831, "event-outcome", "Outcome", E, "Causes and results", "one"),
  slot(832, "event-toll", "Toll", E, "Causes and results", "one"),
  slot(833, "event-impact", "Impact on", E, "Causes and results", "many"),
  slot(840, "event-remembrance", "Remembrance", E, "Memory", "one"),
  slot(841, "event-commemoration", "Commemoration", E, "Memory", "many"),
  slot(842, "event-tone", "Tone", E, "Memory", "many", { softLimit: 2 }),
  slot(843, "event-play", "Role in play", E, "Memory", "many", { authorOnly: true }),
  // Kind banks
  slot(850, "conflict-casus-belli", "Casus belli", E, "Conflict", "many", { when: [K.conflict] }),
  slot(851, "conflict-theatre", "Theatre", E, "Conflict", "one", { when: [K.conflict] }),
  slot(852, "conflict-tactics", "Tactics", E, "Conflict", "many", { when: [K.conflict] }),
  slot(853, "conflict-result", "Result", E, "Conflict", "one", { when: [K.conflict] }),
  slot(854, "conflict-forces", "Forces", E, "Conflict", "one", { when: [K.conflict] }),
  slot(855, "politics-legitimacy", "Legitimacy", E, "Politics", "one", { when: [K.politics] }),
  slot(856, "politics-terms", "Treaty terms", E, "Politics", "many", { when: [K.politics] }),
  slot(857, "politics-choice", "Vote or acclaim", E, "Politics", "one", { when: [K.politics] }),
  slot(858, "efaith-orthodoxy", "Orthodoxy", E, "Faith", "one", { when: [K.faith] }),
  slot(859, "efaith-miracle", "Miracle kind", E, "Faith", "one", { when: [K.faith, K.supernatural] }),
  slot(860, "efaith-reach", "Reach in the faith", E, "Faith", "one", { when: [K.faith] }),
  slot(861, "discovery-field", "Field", E, "Discovery", "many", { when: [K.discovery] }),
  slot(862, "discovery-how", "How", E, "Discovery", "one", { when: [K.discovery] }),
  slot(863, "discovery-spread", "Spread", E, "Discovery", "one", { when: [K.discovery] }),
  slot(864, "eculture-form", "Form", E, "Culture", "one", { when: [K.culture] }),
  slot(865, "eculture-reception", "Reception", E, "Culture", "one", { when: [K.culture] }),
  slot(866, "economy-effect", "Effect", E, "Economy", "many", { when: [K.economy] }),
  slot(867, "economy-goods", "Goods", E, "Economy", "many", { when: [K.economy], from: ["goods"] }),
  slot(868, "disaster-cause", "Cause of the disaster", E, "Disaster", "one", { when: [K.disaster] }),
  slot(869, "disaster-spread", "Spread", E, "Disaster", "one", { when: [K.disaster] }),
  slot(870, "disaster-recovery", "Recovery", E, "Disaster", "one", { when: [K.disaster] }),
  slot(871, "founding-by", "Founded by", E, "Founding", "one", { when: [K.founding] }),
  slot(872, "founding-method", "Method", E, "Founding", "one", { when: [K.founding] }),
  slot(873, "founding-end", "End", E, "Founding", "one", { when: [K.founding] }),
  slot(874, "migration-driver", "Driver", E, "Migration", "many", { when: [K.migration] }),
  slot(875, "migration-scale", "Who moved", E, "Migration", "one", { when: [K.migration] }),
  slot(876, "migration-welcome", "Welcome", E, "Migration", "one", { when: [K.migration] }),
  slot(877, "life-death", "Manner of death", E, "Life", "one", { when: [K.life] }),
  slot(878, "life-marriage", "Marriage kind", E, "Life", "one", { when: [K.life] }),
  slot(879, "supernatural-source", "Source", E, "Supernatural", "one", { when: [K.supernatural] }),
  slot(880, "supernatural-phenomenon", "Phenomenon", E, "Supernatural", "many", {
    when: [K.supernatural],
  }),
  slot(881, "revolution-aim", "Aim", E, "Revolution", "many", { when: [K.revolution] }),
  slot(882, "revolution-result", "Result", E, "Revolution", "one", { when: [K.revolution] }),
];

export const EVENT_BLOCKS: readonly Block[] = [
  ...group("event-kind", [
    [K.conflict, "Conflict", "Armed struggle: wars, battles, sieges, raids."],
    [K.politics, "Politics", "Power and its rules: crownings, treaties, coups, laws."],
    [K.faith, "Faith", "Belief and its institutions: revelations, schisms, councils."],
    [K.discovery, "Discovery", "Finding and making: inventions, voyages, first contacts."],
    [K.culture, "Culture", "Works and celebrations: books, festivals, movements."],
    [K.economy, "Economy", "Wealth and trade: routes, booms, crashes."],
    [K.disaster, "Disaster", "Nature or plague strikes: floods, fires, epidemics."],
    [K.founding, "Founding", "Places and bodies begin or end: foundings, destructions."],
    [K.migration, "Migration", "Peoples move: exoduses, invasions, colonies."],
    [K.life, "Life", "One life's turning points: births, marriages, deaths."],
    [K.supernatural, "Supernatural", "The world beyond acts: prophecies, miracles, curses."],
    [K.revolution, "Revolution", "The order overturned: revolts, secessions, restorations."],
  ]),
  ...Object.entries(SUBKINDS).flatMap(([name, items]) =>
    group(
      `event-sub-${name}`,
      items.map(([n, meaning]) => [subkindId(n), n, meaning]),
    ),
  ),
  ...group("event-shape", [
    [EVENT_SHAPES.moment, "Moment", "Happens on one date."],
    [EVENT_SHAPES.span, "Span", "Lasts from a start to an end."],
    [EVENT_SHAPES.recurring, "Recurring", "Comes back: a festival each spring."],
    [EVENT_SHAPES.process, "Process", "An umbrella over other events, as a war over its battles."],
  ]),
  ...group(
    "event-certainty",
    names("evcert", [
      ["Attested", "Many sources agree."],
      ["Recorded by one side", "Only one side's account survives."],
      ["Disputed", "Sources disagree on what happened."],
      ["Legendary", "Told and retold; the facts are lost."],
      ["Mythical", "Belongs to myth, not history."],
      ["Invented by a faction", "A story made up to serve someone."],
    ]),
  ),
  ...group(
    "event-secrecy",
    names("evsecret", [
      ["Public", "Everyone knows."],
      ["Known to few", "A handful know."],
      ["Rumoured", "Talked of, never proved."],
      ["Hidden", "Kept secret by those who know."],
      ["Author only", "Nobody in the world knows."],
    ]),
  ),
  ...group(
    "event-cause",
    names("evcause", [
      ["Ambition", "Someone wanted more."],
      ["Succession", "Who should rule next."],
      ["Faith", "Belief or its defence."],
      ["Revenge", "An old wrong repaid."],
      ["Famine", "Hunger drove it."],
      ["Trade", "Money, goods, routes."],
      ["Honour", "Pride or an insult."],
      ["Accident", "Nobody meant it."],
      ["Prophecy", "It was foretold."],
      ["Divine will", "A god wanted it."],
      ["Unknown", "Nobody knows why."],
    ]),
  ),
  ...group(
    "event-outcome",
    names("evoutcome", [
      ["Decisive", "Settled the matter."],
      ["Partial", "Settled part of it."],
      ["Inconclusive", "Settled nothing."],
      ["Pyrrhic", "Won at too great a cost."],
      ["Reversed later", "Undone by later events."],
      ["Averted", "Was about to happen, and did not."],
      ["Ongoing", "Not over yet."],
    ]),
  ),
  ...group(
    "event-toll",
    names("evtoll", [
      ["None", "Nobody died."],
      ["Light", "A few dead or ruined."],
      ["Heavy", "Many dead or ruined."],
      ["Devastating", "A land or a people crippled."],
      ["Catastrophic", "A people or a realm wiped out."],
    ]),
  ),
  ...group(
    "event-impact",
    names("evimpact", [
      ["Borders", "Land changed hands."],
      ["Rulers", "Rulers rose or fell."],
      ["Faith", "Belief changed."],
      ["Economy", "Wealth or trade changed."],
      ["Population", "People died, moved or were born."],
      ["Culture", "Customs or art changed."],
      ["Technology", "Tools or knowledge changed."],
      ["Magic", "Magic changed."],
      ["Law", "The law changed."],
    ]),
  ),
  ...group(
    "event-remembrance",
    names("evmemory", [
      ["Forgotten", "Nobody remembers."],
      ["Local memory", "Remembered where it happened."],
      ["Remembered", "In the histories."],
      ["Famous", "Everyone knows of it."],
      ["Legendary", "Told as a legend."],
      ["Taboo", "Not to be spoken of."],
    ]),
  ),
  ...group(
    "event-commemoration",
    names("evcommem", [
      ["Holiday", "A day off in its memory."],
      ["Annual rite", "A rite kept each year."],
      ["Monument", "A stone, a statue, a church."],
      ["Song or epic", "Sung or told in verse."],
      ["Place name", "A place is named after it."],
      ["Mourning day", "A day of grief."],
    ]),
  ),
  ...group(
    "event-tone",
    names("evtone", [
      ["Triumph", "A glorious win."],
      ["Tragedy", "A terrible loss."],
      ["Scandal", "A shameful affair."],
      ["Mystery", "Nobody knows what really happened."],
      ["Turning point", "Things were never the same."],
      ["Farce", "Absurd, laughable."],
    ]),
  ),
  ...group(
    "event-play",
    names("evplay", [
      ["Hook", "Starts an adventure."],
      ["Backstory", "Explains a character or a place."],
      ["Foreshadowing", "Hints at what is to come."],
      ["Secret", "Something the players may uncover."],
      ["Recurring threat", "Will come back."],
    ]),
  ),
  // Conflict
  ...group(
    "conflict-casus-belli",
    names("evbelli", [
      ["Claim", "A claim on land or a title."],
      ["Succession", "Who should rule."],
      ["Faith", "Fought for a faith."],
      ["Revenge", "To repay a wrong."],
      ["Trade", "For routes, ports or markets."],
      ["Liberation", "To free a land or a people."],
      ["Raid for plunder", "For loot."],
    ]),
  ),
  ...group(
    "conflict-theatre",
    names("evtheatre", [
      ["Open field", "Armies meet on open ground."],
      ["Siege", "Around a stronghold."],
      ["Naval", "At sea."],
      ["River crossing", "At a ford or a bridge."],
      ["Mountain pass", "In a pass or a gorge."],
      ["Urban", "In the streets of a town."],
      ["Forest", "Among trees."],
      ["Underground", "In tunnels or caves."],
      ["Aerial", "In the skies."],
    ]),
  ),
  ...group(
    "conflict-tactics",
    names("evtactic", [
      ["Ambush", "Attack from hiding."],
      ["Flanking", "Strike the side or the rear."],
      ["Cavalry charge", "Horsemen break the line."],
      ["Shield wall", "Hold the line."],
      ["Attrition", "Wear the enemy down."],
      ["Scorched earth", "Burn what the enemy could use."],
      ["Siege engines", "Rams, towers, catapults, cannon."],
      ["Sorcery", "Magic on the field."],
    ]),
  ),
  ...group(
    "conflict-result",
    names("evcresult", [
      ["Decisive victory", "One side won outright."],
      ["Pyrrhic victory", "Won, at a ruinous cost."],
      ["Stalemate", "Neither side won."],
      ["Rout", "One side fled in disorder."],
      ["Withdrawal", "One side pulled back in order."],
      ["Negotiated peace", "Ended by agreement."],
      ["Massacre", "One side was slaughtered."],
    ]),
  ),
  ...group(
    "conflict-forces",
    names("evforces", [
      ["Skirmish", "Dozens."],
      ["Company", "Hundreds."],
      ["Army", "Thousands."],
      ["Grand host", "Tens of thousands or more."],
      ["Every able body", "Whole peoples under arms."],
    ]),
  ),
  // Politics
  ...group(
    "politics-legitimacy",
    names("evlegit", [
      ["Lawful", "By the realm's own laws."],
      ["Contested", "Some say lawful, some not."],
      ["Usurped", "Against the law."],
      ["Imposed by a foreign power", "Forced from outside."],
    ]),
  ),
  ...group(
    "politics-terms",
    names("evterms", [
      ["Ceasefire", "Fighting stops."],
      ["Land ceded", "Land changes hands."],
      ["Tribute", "One side pays the other."],
      ["Marriage alliance", "Sealed by a marriage."],
      ["Trade rights", "Merchants may trade."],
      ["Freedom of worship", "A faith is tolerated."],
      ["Hostages", "Hostages are given."],
      ["Demilitarised zone", "No soldiers in a land."],
      ["Mutual defence", "Each defends the other."],
      ["Recognition", "One recognises the other's rule."],
      ["Reparations", "The loser pays for the war."],
    ]),
  ),
  ...group(
    "politics-choice",
    names("evchoice", [
      ["Hereditary", "By birth."],
      ["Election", "By vote."],
      ["Acclamation", "By the cheers of the army or the people."],
      ["Lot", "By chance."],
      ["Conquest", "By the sword."],
    ]),
  ),
  // Faith
  ...group(
    "efaith-orthodoxy",
    names("evorthodoxy", [
      ["Orthodox", "Upholds the accepted teaching."],
      ["Reforming", "Seeks to renew the faith."],
      ["Heretical", "Against the accepted teaching."],
      ["Syncretic", "Blends faiths."],
    ]),
  ),
  ...group(
    "efaith-miracle",
    names("evmiracle", [
      ["Healing", "The sick are cured."],
      ["Vision", "Someone sees what others cannot."],
      ["Sign in the sky", "A comet, an eclipse, a cross of light."],
      ["Relic", "A relic works wonders."],
      ["Resurrection", "The dead live again."],
    ]),
  ),
  ...group(
    "efaith-reach",
    names("evfreach", [
      ["One congregation", "A single community."],
      ["A region", "The faithful of a region."],
      ["The whole faith", "Every believer."],
    ]),
  ),
  // Discovery
  ...group(
    "discovery-field",
    names("evfield", [
      ["Geography", "Lands and seas."],
      ["Astronomy", "Stars and planets."],
      ["Medicine", "Bodies and cures."],
      ["Engineering", "Machines and buildings."],
      ["Alchemy", "Substances and their changes."],
      ["Magic", "The arcane."],
      ["Philosophy", "Ideas."],
    ]),
  ),
  ...group(
    "discovery-how",
    names("evfound", [
      ["Research", "Sought and studied."],
      ["Accident", "Stumbled upon."],
      ["Expedition", "Found on a journey."],
      ["Revelation", "Revealed by a god or a dream."],
      ["Theft", "Taken from others."],
      ["Trade", "Learnt from traders."],
    ]),
  ),
  ...group(
    "discovery-spread",
    names("evdspread", [
      ["Kept secret", "Nobody else knows."],
      ["Guarded by a guild", "Taught only to members."],
      ["Spread slowly", "Over generations."],
      ["Spread at once", "Everyone knew within years."],
    ]),
  ),
  // Culture
  ...group(
    "eculture-form",
    names("evcform", [
      ["Book", "Written."],
      ["Painting", "Painted."],
      ["Building", "Built."],
      ["Music", "Composed or played."],
      ["Play", "Staged."],
      ["Sport", "Played or raced."],
      ["Ritual", "Performed as a rite."],
    ]),
  ),
  ...group(
    "eculture-reception",
    names("evreception", [
      ["Ignored", "Nobody cared."],
      ["Admired", "Praised."],
      ["Scandal", "Outraged people."],
      ["Banned", "Forbidden."],
      ["Canon", "A classic, taught and copied."],
    ]),
  ),
  // Economy
  ...group(
    "economy-effect",
    names("eveeffect", [
      ["Boom", "Wealth grew."],
      ["Bust", "Wealth shrank."],
      ["Inflation", "Prices rose."],
      ["Monopoly", "One holder controls a trade."],
      ["New route", "Goods travel a new way."],
      ["Ruin of a city", "A city lost its living."],
    ]),
  ),
  // Disaster
  ...group(
    "disaster-cause",
    names("evdcause", [
      ["Natural", "The earth, the weather."],
      ["Disease", "A sickness."],
      ["Famine", "Hunger."],
      ["Fire", "Flames."],
      ["War-made", "Caused by war."],
      ["Magical", "Magic gone wrong."],
      ["Divine wrath", "Sent by a god."],
    ]),
  ),
  ...group(
    "disaster-spread",
    names("evspread", [
      ["One place", "Struck one place."],
      ["Along roads", "Travelled with people."],
      ["Along rivers and coasts", "Travelled by water."],
      ["Everywhere at once", "Struck everywhere."],
    ]),
  ),
  ...group(
    "disaster-recovery",
    names("evrecovery", [
      ["Quick", "Within a few years."],
      ["Slow", "Over generations."],
      ["Never", "Never recovered."],
    ]),
  ),
  // Founding
  ...group(
    "founding-by",
    names("evfoundedby", [
      ["Settlers", "Ordinary settlers."],
      ["A ruler", "By a ruler's order."],
      ["A faith", "By a faith or an order."],
      ["A guild", "By merchants or craftsmen."],
      ["Conquerors", "By conquerors."],
      ["Refugees", "By people fleeing."],
    ]),
  ),
  ...group(
    "founding-method",
    names("evmethod", [
      ["Planned", "Laid out by design."],
      ["Grew from a camp", "A camp that stayed."],
      ["Built on ruins", "On the ruins of an older place."],
      ["Magical", "Raised by magic."],
    ]),
  ),
  ...group(
    "founding-end",
    names("evfend", [
      ["Razed", "Destroyed on purpose."],
      ["Abandoned", "Left empty."],
      ["Drowned", "Under water."],
      ["Cursed", "Struck by a curse."],
      ["Absorbed", "Taken into another."],
    ]),
  ),
  // Migration
  ...group(
    "migration-driver",
    names("evdriver", [
      ["War", "Fleeing war."],
      ["Famine", "Fleeing hunger."],
      ["Persecution", "Fleeing persecution."],
      ["Opportunity", "Seeking land or wealth."],
      ["Conquest", "Following a conquest."],
      ["Exile", "Sent away."],
      ["Prophecy", "Following a prophecy."],
    ]),
  ),
  ...group(
    "migration-scale",
    names("evmscale", [
      ["A family", "One household."],
      ["A clan", "A clan or a village."],
      ["A people", "A whole people."],
    ]),
  ),
  ...group(
    "migration-welcome",
    names("evwelcome", [
      ["Welcomed", "Received gladly."],
      ["Tolerated", "Allowed to stay."],
      ["Resisted", "Fought off or kept out."],
      ["Conquered the land", "Took the land by force."],
    ]),
  ),
  // Life
  ...group(
    "life-death",
    names("evdeath", [
      ["Old age", "Died old."],
      ["Illness", "Died of illness."],
      ["Battle", "Fell in battle."],
      ["Execution", "Put to death."],
      ["Assassination", "Murdered."],
      ["Accident", "Died by accident."],
      ["Suicide", "Took their own life."],
      ["Mysterious", "Nobody knows how."],
      ["Ascension", "Did not die, but rose."],
    ]),
  ),
  ...group(
    "life-marriage",
    names("evwed", [
      ["Love", "For love."],
      ["Alliance", "To bind two houses."],
      ["Arranged", "Arranged by the families."],
      ["Secret", "Kept secret."],
      ["Forced", "Against one's will."],
    ]),
  ),
  // Supernatural
  ...group(
    "supernatural-source",
    names("evsource", [
      ["A god", "A god acted."],
      ["A spirit", "A spirit acted."],
      ["A mage", "A mage worked it."],
      ["An artifact", "An object of power."],
      ["Unknown", "Nobody knows."],
    ]),
  ),
  ...group(
    "supernatural-phenomenon",
    names("evphenom", [
      ["Prophecy", "The future told."],
      ["Curse", "A curse laid."],
      ["Portal", "A way opened."],
      ["Apparition", "Something appeared."],
      ["Rift", "The world tore."],
      ["Blessing", "A blessing given."],
    ]),
  ),
  // Revolution
  ...group(
    "revolution-aim",
    names("evaim", [
      ["New ruler", "Replace the ruler."],
      ["New regime", "Replace the way of ruling."],
      ["Independence", "Break away."],
      ["Reform", "Change the laws."],
      ["Restoration", "Bring back the old order."],
    ]),
  ),
  ...group(
    "revolution-result",
    names("evrresult", [
      ["Succeeded", "Got what it wanted."],
      ["Crushed", "Put down."],
      ["Betrayed", "Undone from within."],
      ["Partial", "Got some of it."],
    ]),
  ),
];

const preset = (id: string, name: string, meaning: string, blocks: string[]): Preset => ({
  id,
  name,
  meaning,
  appliesTo: "event",
  blocks,
});

export const EVENT_PRESETS: readonly Preset[] = [
  preset("pitched-battle", "Pitched battle", "Two armies meet in the open field.", [
    K.conflict,
    subkindId("Battle"),
    EVENT_SHAPES.moment,
    "evtheatre-open-field",
    "evforces-army",
  ]),
  preset("siege", "Siege", "A stronghold surrounded until it falls or holds.", [
    K.conflict,
    subkindId("Siege"),
    EVENT_SHAPES.span,
    "evtheatre-siege",
    "evtactic-siege-engines",
  ]),
  preset("naval-battle", "Naval battle", "Fleets meet at sea.", [
    K.conflict,
    subkindId("Naval battle"),
    EVENT_SHAPES.moment,
    "evtheatre-naval",
  ]),
  preset("peace-treaty", "Peace treaty", "Powers end a war on terms.", [
    K.politics,
    subkindId("Treaty"),
    EVENT_SHAPES.moment,
    "evterms-ceasefire",
    "evimpact-borders",
  ]),
  preset("royal-coronation", "Royal coronation", "A ruler crowned by right of birth.", [
    K.politics,
    subkindId("Coronation"),
    EVENT_SHAPES.moment,
    "evlegit-lawful",
    "evchoice-hereditary",
    "evimpact-rulers",
  ]),
  preset("palace-coup", "Palace coup", "Power seized from within the court.", [
    K.politics,
    subkindId("Coup"),
    EVENT_SHAPES.moment,
    "evlegit-usurped",
    "evcause-ambition",
    "evimpact-rulers",
  ]),
  preset("assassination", "Assassination", "A figure of power murdered.", [
    K.politics,
    subkindId("Assassination"),
    EVENT_SHAPES.moment,
    "evtone-tragedy",
  ]),
  preset("church-council", "Church council", "The clergy meet to settle doctrine.", [
    K.faith,
    subkindId("Church council"),
    EVENT_SHAPES.span,
    "evorthodoxy-orthodox",
    "evimpact-faith",
  ]),
  preset("plague-outbreak", "Plague outbreak", "A disease spreads along the roads.", [
    K.disaster,
    subkindId("Epidemic"),
    EVENT_SHAPES.span,
    "evdcause-disease",
    "evspread-along-roads",
    "evtoll-devastating",
    "evimpact-population",
  ]),
  preset("great-fire", "Great fire", "A town burns.", [
    K.disaster,
    subkindId("Fire"),
    EVENT_SHAPES.moment,
    "evdcause-fire",
    "evspread-one-place",
  ]),
  preset("voyage-of-discovery", "Voyage of discovery", "Ships sail into the unknown.", [
    K.discovery,
    subkindId("Voyage"),
    EVENT_SHAPES.span,
    "evfield-geography",
    "evfound-expedition",
  ]),
  preset("founding-of-a-city", "Founding of a city", "A town laid out where none stood.", [
    K.founding,
    subkindId("Founding of a city"),
    EVENT_SHAPES.moment,
    "evmethod-planned",
  ]),
  preset("royal-wedding", "Royal wedding", "Two houses joined by marriage.", [
    K.life,
    subkindId("Marriage"),
    EVENT_SHAPES.moment,
    "evwed-alliance",
  ]),
  preset("peasant-revolt", "Peasant revolt", "The poor rise against their lords.", [
    K.revolution,
    subkindId("Revolt"),
    EVENT_SHAPES.span,
    "evaim-reform",
  ]),
];

const f = (
  key: string,
  label: string,
  kind: FieldDef["kind"],
  when: string[],
  sort: number,
  targets?: string[],
): FieldDef => ({
  type: "event",
  key,
  label,
  kind,
  timeVarying: false,
  sort,
  when,
  ...(targets ? { targets } : {}),
});

/** The fields each kind opens (Outcome, for every event, is older). */
export const EVENT_FIELDS: readonly FieldDef[] = [
  f("casualties", "Casualties", "number", [K.conflict, K.disaster], 2),
  f("victor", "Victor", "entry", [K.conflict, K.revolution], 3, ["person", "group", "polity"]),
  f("founded", "Founded", "entry", [K.founding], 4, ["place", "group", "polity", "thing"]),
  f("discovered", "Discovered or invented", "entry", [K.discovery], 5, ["idea", "thing", "place"]),
  f("law_enacted", "Law enacted", "entry", [K.politics], 6, ["law"]),
  f("work_created", "Work created", "entry", [K.culture], 7, ["thing", "idea"]),
  f("recurs", "Recurs", "text", [EVENT_SHAPES.recurring], 8),
];

/** Old event types and what they become: [kind, subkind]. */
export const EVENT_TYPE_KINDS: Record<string, [string, string]> = {
  war: [K.conflict, subkindId("War")],
  battle: [K.conflict, subkindId("Battle")],
  treaty: [K.politics, subkindId("Treaty")],
};

/** Kinds read off a title: "Battle of Hastings" is a Conflict, a Battle. First match wins. */
const TITLE_KINDS: [RegExp, string][] = [
  [/^(the )?(first |second |third )?battle of\b/i, "Battle"],
  [/^(the )?siege of\b/i, "Siege"],
  [/^(the )?(treaty|peace|concordat) of\b/i, "Treaty"],
  [/^(the )?founding of\b/i, "Founding of a city"],
  [/^(the )?death of\b/i, "Death"],
  [/^(the )?coronation of\b/i, "Coronation"],
  [/^(the )?assassination of\b/i, "Assassination"],
  [/^(the )?council of\b/i, "Church council"],
  [/^(the )?(sack|destruction|fall) of\b/i, "Destruction"],
  [/\bcivil war\b/i, "Civil war"],
  [/\bwars?\b/i, "War"],
  [/\b(revolt|rebellion)\b/i, "Revolt"],
  [/\brevolution\b/i, "Revolution"],
  [/\bplague\b|\bblack death\b|\bepidemic\b/i, "Epidemic"],
];

/** The kind and subkind a title gives away, if it does: ["evkind-conflict", "evsub-battle"]. */
export function guessEventKind(title: string): [string, string] | undefined {
  for (const [re, sub] of TITLE_KINDS)
    if (re.test(title)) {
      const id = subkindId(sub);
      return [SUBKIND_KIND[id]!, id];
    }
  return undefined;
}
