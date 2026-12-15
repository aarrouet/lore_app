/**
 * The place banks: a place's form (exactly one: Landform, Settlement, Structure, Room...), its
 * functions (several, dated: Seat of power, Holy site, Port...) and about sixty banks in eight
 * families (standing, land and nature, built form, life, supernatural, renown, function, map
 * presence). A place stays geography only: rulers, cultures and faiths are still coverages.
 * A ruin is a Condition, not a form, so a ruined castle is still a Structure with its history.
 */
import type { Block, Preset, Slot } from "./blocks.js";
import type { FieldDef } from "./defaults.js";
import { group, names, slot } from "./banks-kit.js";

const PL = ["place"];

export const FORMS = {
  landform: "form-landform",
  waterbody: "form-waterbody",
  underground: "form-underground",
  settlement: "form-settlement",
  district: "form-district",
  structure: "form-structure",
  room: "form-room",
  route: "form-route",
  mobile: "form-mobile",
  otherworldly: "form-otherworldly",
} as const;

export const FUNCTIONS = {
  seat: "function-seat",
  holy: "function-holy-site",
  fort: "function-fortification",
  market: "function-market",
  port: "function-port",
  production: "function-production",
  dwelling: "function-dwelling",
  learning: "function-learning",
  magic: "function-magic-site",
  justice: "function-justice",
  burial: "function-burial",
  leisure: "function-leisure",
  lair: "function-lair",
  game: "function-game",
} as const;

const F = FORMS;
const U = FUNCTIONS;

/**
 * The forms a place of each form may sit inside. A place whose parent has another form gets a
 * warning (a Room should be in a Structure). Routes cross places and have no single parent;
 * Otherworldly places may be roots beside the World.
 */
export const FORM_PARENTS: Record<string, readonly string[]> = {
  [F.landform]: [F.landform, F.waterbody, F.otherworldly, F.underground],
  [F.waterbody]: [F.landform, F.waterbody, F.underground, F.otherworldly],
  [F.underground]: [F.landform, F.underground, F.waterbody, F.otherworldly, F.settlement],
  [F.settlement]: [F.landform, F.underground, F.otherworldly, F.waterbody],
  [F.district]: [F.settlement, F.structure, F.district, F.mobile],
  [F.structure]: [
    F.district,
    F.settlement,
    F.landform,
    F.structure,
    F.underground,
    F.waterbody,
    F.otherworldly,
  ],
  [F.room]: [F.structure, F.underground, F.mobile, F.room],
  [F.route]: [],
  [F.mobile]: [F.landform, F.waterbody, F.otherworldly, F.underground, F.settlement],
  [F.otherworldly]: [F.otherworldly],
};

/**
 * What a place of each built-in type starts with when it picks no form: its form, map tier and
 * shape, proposed and overridable (a huge cathedral can show at settlement tier).
 */
export const PLACE_TYPE_DEFAULTS: Record<string, readonly string[]> = {
  world: [F.landform, "map-tier-world", "shape-area"],
  continent: [F.landform, "map-tier-continent", "shape-area"],
  region: [F.landform, "map-tier-region", "shape-area"],
  island: [F.landform, "map-tier-region", "shape-area", "terrain-coast"],
  sea: [F.waterbody, "map-tier-region", "shape-area"],
  river: [F.waterbody, "map-tier-region", "shape-line"],
  mountains: [F.landform, "map-tier-region", "shape-area", "terrain-mountains"],
  forest: [F.landform, "map-tier-region", "shape-area", "terrain-forest"],
  desert: [F.landform, "map-tier-region", "shape-area", "terrain-desert"],
  city: [F.settlement, "map-tier-settlement", "shape-point"],
  village: [F.settlement, "map-tier-locality", "shape-point"],
  district: [F.district, "map-tier-district", "shape-area"],
  street: [F.route, "map-tier-district", "shape-line"],
  building: [F.structure, "map-tier-site", "shape-point"],
  floor: [F.room, "map-tier-room", "shape-area"],
  room: [F.room, "map-tier-room", "shape-area"],
  landmark: [F.structure, "map-tier-site", "shape-point"],
  ruin: [F.structure, "map-tier-site", "shape-point", "condition-ruined"],
};

/** Slots whose picks flow down the place tree until a child picks its own (a village takes its valley's climate). */
const INHERITED = { inherit: true } as const;
/** Place slots do not inherit unless marked: a region's ruin is not its villages' ruin. */
const pslot = (...args: Parameters<typeof slot>): Slot => {
  const [sort, id, name, appliesTo, grp, mode, opts] = args;
  return slot(sort, id, name, appliesTo, grp, mode, { inherit: false, ...opts });
};

export const PLACE_SLOTS: readonly Slot[] = [
  // Form and functions
  pslot(400, "form", "Form", PL, "Form and functions", "one", { default: F.landform }),
  pslot(401, "function", "Functions", PL, "Form and functions", "many"),
  // A. Standing
  pslot(410, "place-notability", "Notability", PL, "Standing", "one"),
  pslot(411, "size-tier", "Size", PL, "Standing", "one", { when: [F.settlement] }),
  pslot(412, "legal-standing", "Legal standing", PL, "Standing", "one"),
  pslot(413, "condition", "Condition", PL, "Standing", "one"),
  pslot(414, "accessibility", "Accessibility", PL, "Standing", "one"),
  pslot(415, "ownership", "Ownership", PL, "Standing", "one"),
  pslot(416, "place-archetype", "Place archetype", PL, "Standing", "many", {
    softLimit: 2,
    authorOnly: true,
  }),
  // B. Land and nature
  pslot(420, "terrain", "Terrain", PL, "Land and nature", "many", { softLimit: 3, ...INHERITED }),
  pslot(421, "place-climate", "Climate", PL, "Land and nature", "one", INHERITED),
  pslot(422, "seasons", "Seasons", PL, "Land and nature", "one", INHERITED),
  pslot(423, "water-type", "Water type", PL, "Land and nature", "one", { when: [F.waterbody] }),
  pslot(424, "navigability", "Navigability", PL, "Land and nature", "one", { when: [F.waterbody] }),
  pslot(425, "hazard", "Natural hazards", PL, "Land and nature", "many", INHERITED),
  pslot(426, "wonder", "Natural wonders", PL, "Land and nature", "many"),
  pslot(427, "fertility", "Fertility", PL, "Land and nature", "one", INHERITED),
  pslot(428, "underground-light", "Light", PL, "Land and nature", "one", {
    when: [F.underground],
    ...INHERITED,
  }),
  pslot(429, "underground-air", "Air", PL, "Land and nature", "one", { when: [F.underground], ...INHERITED }),
  pslot(430, "underground-water", "Water", PL, "Land and nature", "one", {
    when: [F.underground],
    ...INHERITED,
  }),
  // C. Built form
  pslot(440, "structure-type", "Structure type", PL, "Built form", "one", { when: [F.structure] }),
  pslot(441, "architecture", "Architecture style", PL, "Built form", "one", {
    when: [F.structure, F.settlement, F.district],
  }),
  pslot(442, "material", "Building material", PL, "Built form", "many", {
    softLimit: 2,
    when: [F.structure, F.settlement, F.district, F.mobile],
  }),
  pslot(443, "layout", "Layout", PL, "Built form", "one", { when: [F.settlement, F.district] }),
  pslot(444, "defence", "Defences", PL, "Built form", "many", {
    when: [F.settlement, F.structure, F.district, F.mobile],
    levels: ["Weak", "Sound", "Strong", "Legendary"],
  }),
  pslot(445, "infrastructure", "Infrastructure", PL, "Built form", "many", {
    when: [F.settlement, F.district, F.structure],
  }),
  pslot(446, "room-type", "Room type", PL, "Built form", "one", { when: [F.room] }),
  pslot(447, "room-access", "Access", PL, "Built form", "one", { when: [F.room] }),
  pslot(448, "route-kind", "Route kind", PL, "Built form", "one", { when: [F.route] }),
  pslot(449, "carrier", "Carrier", PL, "Built form", "one", { when: [F.mobile] }),
  pslot(450, "plane-kind", "Plane kind", PL, "Built form", "one", { when: [F.otherworldly] }),
  pslot(451, "reality-law", "Laws of reality", PL, "Built form", "many", { when: [F.otherworldly] }),
  // D. Life
  pslot(460, "economy", "Economy focus", PL, "Life", "many", { softLimit: 3 }),
  pslot(461, "place-wealth", "Wealth", PL, "Life", "one"),
  pslot(462, "order", "Order", PL, "Life", "one", INHERITED),
  pslot(463, "atmosphere", "Atmosphere", PL, "Life", "many", { softLimit: 3 }),
  pslot(464, "local-law", "Local laws and customs", PL, "Life", "many", INHERITED),
  pslot(465, "festival", "Festivals and fairs", PL, "Life", "many"),
  pslot(466, "danger", "Dangers", PL, "Life", "many"),
  // E. Supernatural
  pslot(470, "magic-intensity", "Magic intensity", PL, "Supernatural", "one", INHERITED),
  pslot(471, "phenomenon", "Magical phenomena", PL, "Supernatural", "many"),
  pslot(472, "sanctity", "Sanctity", PL, "Supernatural", "many"),
  pslot(473, "presence", "Presences", PL, "Supernatural", "many"),
  pslot(474, "planar-tie", "Planar ties", PL, "Supernatural", "many"),
  pslot(475, "ward", "Wards and blessings", PL, "Supernatural", "many"),
  // F. Renown
  pslot(480, "place-epithet", "Epithet", PL, "Renown", "one"),
  pslot(481, "place-reputation", "Reputation", PL, "Renown", "many"),
  pslot(482, "legend", "Legends and rumours", PL, "Renown", "many"),
  pslot(483, "place-secret", "Secrets", PL, "Renown", "many"),
  pslot(484, "discovery", "Discovery", PL, "Renown", "many"),
  // G. Function banks
  pslot(490, "seat-kind", "Kind of seat", PL, "Function", "one", { when: [U.seat] }),
  pslot(491, "holy-rank", "Holy site rank", PL, "Function", "one", { when: [U.holy] }),
  pslot(492, "temple-kind", "Temple kind", PL, "Function", "one", { when: [U.holy] }),
  pslot(493, "fort-class", "Fortification class", PL, "Function", "one", { when: [U.fort] }),
  pslot(494, "market-kind", "Market kind", PL, "Function", "many", { when: [U.market] }),
  pslot(495, "goods", "Goods traded or made", PL, "Function", "many", {
    when: [U.market, U.production, U.port],
    from: ["trade-good"],
  }),
  pslot(496, "port-class", "Port class", PL, "Function", "one", { when: [U.port] }),
  pslot(497, "institution", "Institution kind", PL, "Function", "many", { when: [U.learning] }),
  pslot(498, "magic-site-kind", "Magic site kind", PL, "Function", "one", { when: [U.magic] }),
  pslot(499, "prison-security", "Prison security", PL, "Function", "one", { when: [U.justice] }),
  pslot(500, "burial-kind", "Burial kind", PL, "Function", "one", { when: [U.burial] }),
  pslot(501, "dwelling-kind", "Kind of dwelling", PL, "Function", "one", { when: [U.dwelling] }),
  pslot(502, "leisure-kind", "Kind of hospitality", PL, "Function", "many", { when: [U.leisure] }),
  pslot(503, "place-game-role", "Role in play", PL, "Function", "many", { when: [U.game], authorOnly: true }),
  // H. Map presence
  pslot(510, "map-tier", "Map tier", PL, "Map presence", "one"),
  pslot(511, "marker", "Marker icon", PL, "Map presence", "one"),
  pslot(512, "label-priority", "Label priority", PL, "Map presence", "one"),
  pslot(513, "shape", "Shape", PL, "Map presence", "one"),
];

const needs = (text: string, blocks: string[]) => ({ requires: { text, blocks } });

export const PLACE_BLOCKS: readonly Block[] = [
  // ---- Form: exactly one, dated when it changes (a flooded valley, a buried temple)
  ...group("form", [
    [
      F.landform,
      "Landform",
      "Land: continents, regions, mountains, valleys, islands, plains.",
      { rule: "form-parent" },
    ],
    [
      F.waterbody,
      "Waterbody",
      "Oceans, seas, lakes, rivers, marshes, straits, springs.",
      { rule: "form-parent" },
    ],
    [
      F.underground,
      "Underground",
      "Caves, cavern networks, deep realms, natural tunnels.",
      { rule: "form-parent" },
    ],
    [
      F.settlement,
      "Settlement",
      "Metropolis, city, town, village, hamlet, camp, outpost.",
      { rule: "form-parent" },
    ],
    [
      F.district,
      "District",
      "Quarters, wards, neighbourhoods, squares, docks, estates.",
      { rule: "form-parent" },
    ],
    [
      F.structure,
      "Structure",
      "Buildings, castles, towers, bridges, walls, monuments.",
      { rule: "form-parent" },
    ],
    [F.room, "Room", "Floors, halls, rooms, cells, vaults, secret chambers.", { rule: "form-parent" }],
    [F.route, "Route", "Roads, passes, trade routes, sea lanes, canals, portal chains."],
    [
      F.mobile,
      "Mobile",
      "Ships, caravans, flying cities, nomad camps, moving fortresses.",
      { rule: "form-parent" },
    ],
    [
      F.otherworldly,
      "Otherworldly",
      "Planes, pocket dimensions, afterlives, dream and spirit worlds.",
      { rule: "form-parent" },
    ],
  ]),
  // ---- Functions: zero or more, each dated
  ...group("function", [
    [U.seat, "Seat of power", "A polity, title or ruler sits here: capital, court, palace."],
    [U.holy, "Holy site", "Sacred to a faith: relics, pilgrims, rites."],
    [U.fort, "Fortification", "Garrisoned and defended; guards a pass, river or border."],
    [U.market, "Market and trade", "Goods change hands; fairs and routes meet here."],
    [U.port, "Port", "Ships dock here: harbour, river port, skyport.", { rule: "needs-water" }],
    [U.production, "Production", "Farms, mines, quarries, workshops, fisheries, mills."],
    [
      U.dwelling,
      "Dwelling",
      "Someone lives here: a home, manor, barracks, clan hall.",
      { incompatible: ["access-sealed", "access-unreachable"] },
    ],
    [U.learning, "Learning and culture", "School, library, academy, theatre, archive, observatory."],
    [U.magic, "Magic site", "A place of power, ritual circle, nexus or portal."],
    [U.justice, "Justice and confinement", "Court, prison or execution ground."],
    [U.burial, "Burial and memory", "Cemetery, tomb, mausoleum, memorial."],
    [U.leisure, "Hospitality and leisure", "Inn, tavern, bathhouse, arena, pleasure garden."],
    [U.lair, "Lair or hideout", "Something lurks here: a monster, a gang, a cult, a dragon."],
    [U.game, "Game role", "Gameplay data kept apart from the lore: hub, dungeon, safe zone..."],
  ]),
  // ---- A. Standing
  ...group(
    "place-notability",
    names("place-notability", [
      ["World-famous", "Known everywhere; labelled from the widest zoom."],
      ["Realm-known", "Known across a realm."],
      ["Regional", "Known in its region."],
      ["Local", "Known to its neighbours."],
      ["Obscure", "Barely known."],
    ]),
  ),
  ...group(
    "size-tier",
    names("size", [
      ["Metropolis", "Hundreds of thousands or more."],
      ["Great city", "A great city of its age."],
      ["City", "A city with walls, markets and many trades."],
      ["Town", "A market town."],
      ["Village", "Farms around a church or well."],
      ["Hamlet", "A few households."],
      ["Camp", "A temporary settlement."],
    ]),
  ),
  ...group(
    "legal-standing",
    names("standing", [
      ["Capital", "Seat of a realm's government."],
      ["Free city", "Answers to no lord but its own council."],
      ["Chartered town", "Holds rights by charter."],
      ["Crown land", "Belongs to the ruler."],
      ["Church land", "Belongs to a faith."],
      ["Neutral ground", "Belongs to no side."],
      ["Sanctuary", "Fugitives may not be taken here."],
      ["Forbidden zone", "Entry is banned."],
      ["No man's land", "Claimed by no one, or by everyone."],
    ]),
  ),
  ...group("condition", [
    ["condition-thriving", "Thriving", "Growing and full of life.", { opposite: "condition-abandoned" }],
    ["condition-prosperous", "Prosperous", "Wealthy and well kept."],
    ["condition-stable", "Stable", "Neither growing nor declining."],
    ["condition-declining", "Declining", "Past its best."],
    ["condition-damaged", "Damaged", "Hurt by war, fire or disaster."],
    [
      "condition-abandoned",
      "Abandoned",
      "No one lives here any more.",
      { opposite: "condition-thriving", incompatible: [U.dwelling] },
    ],
    ["condition-ruined", "Ruined", "Broken walls and empty halls."],
    ["condition-destroyed", "Destroyed", "Razed; little or nothing remains."],
    ["condition-buried", "Buried", "Under earth, sand or ash."],
    ["condition-sunken", "Sunken", "Under water."],
    ["condition-rebuilt", "Rebuilt", "Raised again after its fall."],
  ]),
  ...group(
    "accessibility",
    names("access", [
      ["Open", "Anyone may come."],
      ["Restricted", "Only some may enter."],
      ["Private", "Only the owner's people."],
      ["Secret", "Few know it exists."],
      ["Sealed", "Closed off; no one enters.", { incompatible: [U.dwelling] }],
      ["Lost", "Its way in is forgotten."],
      ["Unreachable", "Cannot be reached at all.", { incompatible: [U.dwelling] }],
    ]),
  ),
  ...group(
    "ownership",
    names("owned", [
      ["Crown", ""],
      ["Noble", ""],
      ["Church", ""],
      ["Guild", ""],
      ["Communal", ""],
      ["Private", ""],
      ["Ownerless", ""],
      ["Contested", ""],
    ]),
  ),
  ...group(
    "place-archetype",
    names("place-archetype", [
      ["Sanctuary", "Where the hunted find safety."],
      ["Crossroads", "Where roads, peoples and stories meet."],
      ["Frontier", "The edge of the known."],
      ["Forbidden place", "Where no one should go."],
      ["Lost paradise", "A wonder that was, and is no more."],
      ["Den of vice", "Where every sin is for sale."],
      ["Last bastion", "The final stand."],
      ["Cursed ground", "Where nothing goes right."],
    ]),
  ),
  // ---- B. Land and nature
  ...group(
    "terrain",
    names("terrain", [
      ["Mountains", ""],
      ["Hills", ""],
      ["Plains", ""],
      ["Forest", ""],
      ["Jungle", ""],
      ["Desert", ""],
      ["Tundra", ""],
      ["Steppe", ""],
      ["Swamp", ""],
      ["Coast", ""],
      ["Badlands", ""],
      ["Volcanic", ""],
      ["Glacier", ""],
    ]),
  ),
  ...group(
    "place-climate",
    names("climate", [
      ["Polar", ""],
      ["Subarctic", ""],
      ["Temperate", ""],
      ["Mediterranean", ""],
      ["Arid", ""],
      ["Monsoon", ""],
      ["Tropical", ""],
      ["Magical", "Eternal winter, endless dusk or another unnatural weather."],
    ]),
  ),
  ...group(
    "seasons",
    names("seasons", [
      ["Four seasons", ""],
      ["Wet and dry", ""],
      ["Endless summer", ""],
      ["Long winters", ""],
      ["The world's own", "Seasons from the world's calendar."],
    ]),
  ),
  ...group(
    "water-type",
    names("water", [
      ["Fresh", ""],
      ["Salt", ""],
      ["Brackish", ""],
      ["Hot springs", ""],
      ["Magical", ""],
      ["Poisoned", ""],
    ]),
  ),
  ...group(
    "navigability",
    names("navigable", [
      ["Deep sea", "Open to great ships."],
      ["Coastal only", "Ships keep close to land."],
      ["Navigable river", "Barges and river ships."],
      ["Small boats", "Only small boats pass."],
      ["Impassable", "No boat passes."],
      ["Frozen part of the year", "Closed by ice in winter."],
    ]),
  ),
  ...group(
    "hazard",
    names("hazard", [
      ["Earthquakes", ""],
      ["Floods", ""],
      ["Eruptions", ""],
      ["Storms", ""],
      ["Avalanches", ""],
      ["Wildfires", ""],
      ["Sandstorms", ""],
      ["Sinkholes", ""],
    ]),
  ),
  ...group(
    "wonder",
    names("wonder", [
      ["Great waterfall", ""],
      ["Giant tree", ""],
      ["Crater", ""],
      ["Singing caves", ""],
      ["Aurora", ""],
      ["Crystal fields", ""],
    ]),
  ),
  ...group(
    "fertility",
    names("fertility", [
      ["Barren", ""],
      ["Poor", ""],
      ["Fair", ""],
      ["Fertile", ""],
      ["Abundant", ""],
    ]),
  ),
  ...group(
    "underground-light",
    names("light", [
      ["Lit", ""],
      ["Dim", ""],
      ["Dark", ""],
    ]),
  ),
  ...group(
    "underground-air",
    names("air", [
      ["Breathable", ""],
      ["Stale", ""],
      ["Foul", ""],
      ["Poisonous", ""],
    ]),
  ),
  ...group(
    "underground-water",
    names("cave-water", [
      ["Dry", ""],
      ["Damp", ""],
      ["Flooded", ""],
      ["Underground river", ""],
    ]),
  ),
  // ---- C. Built form
  ...group(
    "structure-type",
    names("structure", [
      ["House", ""],
      ["Hall", ""],
      ["Keep", ""],
      ["Castle", ""],
      ["Tower", ""],
      ["Temple", ""],
      ["Palace", ""],
      ["Warehouse", ""],
      ["Mill", ""],
      ["Bridge", ""],
      ["Lighthouse", ""],
      ["Wall", ""],
      ["Monument", ""],
      ["Tomb", ""],
    ]),
  ),
  ...group(
    "architecture",
    names("arch", [
      ["Vernacular", "Built the local way, from local materials."],
      ["Classical", "Columns, pediments and proportion."],
      ["Romanesque", "Round arches and thick walls."],
      ["Gothic", "Pointed arches, ribbed vaults, tall windows."],
      ["Renaissance", "Classical forms reborn."],
      ["Baroque", "Curves, gold and drama."],
      ["Fortified", "Built first to be defended."],
      ["Monumental", "Built to awe."],
      ["Otherworldly", "No mortal hand designed this."],
    ]),
  ),
  ...group(
    "material",
    names("built", [
      ["Stone", ""],
      ["Timber", ""],
      ["Brick", ""],
      ["Mud", ""],
      ["Marble", ""],
      ["Ice", ""],
      ["Bone", ""],
      ["Living wood", ""],
      ["Crystal", ""],
      ["Magically grown", ""],
    ]),
  ),
  ...group(
    "layout",
    names("layout", [
      ["Organic", "Streets grew as they pleased."],
      ["Grid", "Straight streets at right angles."],
      ["Radial", "Streets spread from a centre."],
      ["Terraced", "Built in steps up a slope."],
      ["Vertical", "Built upward, level on level."],
      [
        "Cliff-carved",
        "Cut into a cliff face.",
        needs("Mountains or hills", ["terrain-mountains", "terrain-hills"]),
      ],
      ["Floating", "On water or in the air."],
      ["Underground warrens", "Tunnels and halls below."],
      ["Ring around a citadel", "Rings of streets around a stronghold."],
    ]),
  ),
  ...group(
    "defence",
    names("defence", [
      ["Palisade", ""],
      ["Stone walls", ""],
      ["Moat", ""],
      ["Citadel", ""],
      ["Towers", ""],
      ["Gatehouse", ""],
      ["Magical wards", ""],
      ["Natural defences", ""],
    ]),
  ),
  ...group(
    "infrastructure",
    names("infra", [
      ["Paved streets", ""],
      ["Sewers", ""],
      ["Aqueduct", ""],
      ["Harbour", ""],
      ["Street lamps", ""],
      ["Magical lighting", ""],
      ["Teleport circle", ""],
      ["Public baths", ""],
    ]),
  ),
  ...group(
    "room-type",
    names("room", [
      ["Great hall", ""],
      ["Throne room", ""],
      ["Bedchamber", ""],
      ["Kitchen", ""],
      ["Chapel", ""],
      ["Library", ""],
      ["Vault", ""],
      ["Cell", ""],
      ["Armoury", ""],
      ["Secret room", ""],
    ]),
  ),
  ...group(
    "room-access",
    names("room-access", [
      ["Open", ""],
      ["Private", ""],
      ["Locked", ""],
      ["Sealed", ""],
      ["Hidden", ""],
      ["Trapped", ""],
    ]),
  ),
  ...group(
    "route-kind",
    names("route", [
      ["Road", ""],
      ["Path", ""],
      ["Pass", ""],
      ["River route", ""],
      ["Sea lane", ""],
      ["Canal", ""],
      ["Portal chain", ""],
      ["Migration path", ""],
    ]),
  ),
  ...group(
    "carrier",
    names("carrier", [
      ["Ship", ""],
      ["Airship", ""],
      ["Caravan", ""],
      ["Nomad camp", ""],
      ["Flying island", ""],
      ["Living creature", "A giant beast carrying a town."],
    ]),
  ),
  ...group(
    "plane-kind",
    names("plane", [
      ["Afterlife", ""],
      ["Elemental plane", ""],
      ["Dream realm", ""],
      ["Spirit world", ""],
      ["Pocket dimension", ""],
      ["Prison plane", ""],
    ]),
  ),
  ...group(
    "reality-law",
    names("reality", [
      ["Time runs differently", ""],
      ["Magic is stronger", ""],
      ["The dead walk", ""],
      ["No sun", ""],
      ["Thoughts take shape", ""],
    ]),
  ),
  // ---- D. Life
  ...group(
    "economy",
    names("economy", [
      ["Farming", ""],
      ["Herding", ""],
      ["Mining", ""],
      ["Fishing", ""],
      ["Crafts", ""],
      ["Trade", ""],
      ["Pilgrimage", ""],
      ["Learning", ""],
      ["Magic", ""],
      ["Piracy", ""],
      ["War", ""],
      ["Tourism", ""],
    ]),
  ),
  ...group(
    "place-wealth",
    names("place-wealth", [
      ["Destitute", ""],
      ["Poor", ""],
      ["Modest", ""],
      ["Comfortable", ""],
      ["Rich", ""],
      ["Opulent", ""],
    ]),
  ),
  ...group(
    "order",
    names("order", [
      ["Safe", ""],
      ["Policed", ""],
      ["Rough", ""],
      ["Lawless", ""],
      ["War zone", ""],
      ["Martial law", ""],
    ]),
  ),
  ...group(
    "atmosphere",
    names("mood", [
      ["Bustling", ""],
      ["Sleepy", ""],
      ["Grim", ""],
      ["Festive", ""],
      ["Oppressive", ""],
      ["Eerie", ""],
      ["Sacred", ""],
      ["Decadent", ""],
      ["Cosmopolitan", ""],
    ]),
  ),
  ...group("local-law", [
    ["law-no-weapons", "No weapons inside the walls", "Arms are left at the gate."],
    ["law-no-magic", "No magic", "Practising magic is forbidden here.", { rule: "no-magic" }],
    ["law-curfew", "Curfew", "Streets are closed at night."],
    ["law-sanctuary", "Sanctuary for fugitives", "No one may be seized here."],
    ["law-register", "Outsiders must register", "Strangers give their name at the gate."],
    ["law-closed", "Closed to some", "A people, species or faith may not enter."],
  ]),
  ...group(
    "festival",
    names("festival", [
      ["Harvest festival", ""],
      ["Midwinter feast", ""],
      ["Great fair", ""],
      ["Saint's day", ""],
      ["Founding day", ""],
      ["Carnival", ""],
    ]),
  ),
  ...group(
    "danger",
    names("danger", [
      ["Bandits", ""],
      ["Monsters", ""],
      ["Disease", ""],
      ["Slavers", ""],
      ["Pirates", ""],
      ["Cave-ins", ""],
      ["Wild magic", ""],
      ["Wild beasts", ""],
    ]),
  ),
  // ---- E. Supernatural
  ...group(
    "magic-intensity",
    names("intensity", [
      ["Dead zone", "No magic works here."],
      ["Weak", ""],
      ["Normal", ""],
      ["Strong", ""],
      ["Overflowing", "Magic spills over on its own."],
    ]),
  ),
  ...group(
    "phenomenon",
    names("phenomenon", [
      ["Ley nexus", ""],
      ["Wild magic", ""],
      ["Time slip", ""],
      ["Perpetual night", ""],
      ["Floating stones", ""],
      ["Gravity anomaly", ""],
      ["Echoes of the past", ""],
    ]),
  ),
  ...group(
    "sanctity",
    names("sanctity", [
      ["Holy", "Note the faith it is holy to."],
      ["Consecrated", ""],
      ["Neutral", ""],
      ["Profane", ""],
      ["Desecrated", ""],
      ["Cursed", ""],
    ]),
  ),
  ...group(
    "presence",
    names("presence", [
      ["Haunted", ""],
      ["Spirit-bound", ""],
      ["Guarded by a guardian", ""],
      ["Dragon's domain", ""],
      ["Watched by a god", ""],
    ]),
  ),
  ...group(
    "planar-tie",
    names("planar", [
      ["Portal", ""],
      ["Thin veil", ""],
      ["Crossing point", ""],
      ["Mirror of another plane", ""],
      ["Conjunction site", ""],
    ]),
  ),
  ...group(
    "ward",
    names("ward", [
      ["Protected from the undead", ""],
      ["Protected from scrying", ""],
      ["Protected from fire", ""],
      ["Blessed harvest", ""],
      ["Cursed soil", ""],
    ]),
  ),
  // ---- F. Renown
  ...group(
    "place-epithet",
    names("place-epithet", [
      ["the Eternal City", ""],
      ["the City of Bells", ""],
      ["the Last Harbour", ""],
      ["the Weeping Hills", ""],
      ["the Golden", ""],
      ["the Holy", ""],
    ]),
  ),
  ...group(
    "place-reputation",
    names("place-rep", [
      ["Holy", ""],
      ["Cursed", ""],
      ["Decadent", ""],
      ["Scholarly", ""],
      ["Dangerous", ""],
      ["Impregnable", ""],
      ["Cradle of a people", ""],
      ["Wonder of the world", ""],
    ]),
  ),
  ...group(
    "legend",
    names("legend", [
      ["Buried treasure", ""],
      ["A sleeping king", ""],
      ["A lost entrance", ""],
      ["A monster below", ""],
      ["A curse on intruders", ""],
    ]),
  ),
  ...group(
    "place-secret",
    names("place-secret", [
      ["Hidden passage", ""],
      ["Secret cult headquarters", ""],
      ["Smuggling cache", ""],
      ["Prisoner off the records", ""],
      ["Buried evidence", ""],
    ]),
  ),
  ...group(
    "discovery",
    names("discovery", [
      ["Known", "Note to whom."],
      ["Mapped", ""],
      ["Rumoured", ""],
      ["Unknown", ""],
      ["Lost", ""],
      ["Rediscovered", ""],
    ]),
  ),
  // ---- G. Function banks
  ...group(
    "seat-kind",
    names("seat", [
      ["Capital", ""],
      ["Winter capital", ""],
      ["Regional seat", ""],
      ["Court", ""],
      ["Palace", ""],
      ["Governor's residence", ""],
    ]),
  ),
  ...group(
    "holy-rank",
    names("holy", [
      ["Holiest site", ""],
      ["Major holy site", ""],
      ["Minor shrine", ""],
      ["Wayside shrine", ""],
    ]),
  ),
  ...group(
    "temple-kind",
    names("temple", [
      ["Cathedral", ""],
      ["Temple", ""],
      ["Chapel", ""],
      ["Monastery", ""],
      ["Mosque", ""],
      ["Oracle", ""],
      ["Sacred grove", ""],
    ]),
  ),
  ...group(
    "fort-class",
    names("fort", [
      ["Citadel", ""],
      ["Castle", ""],
      ["Fort", ""],
      ["Watchtower", ""],
      ["Border post", ""],
      ["Siege camp", ""],
    ]),
  ),
  ...group(
    "market-kind",
    names("market", [
      ["Weekly market", ""],
      ["Great fair", ""],
      ["Bazaar", ""],
      ["Port market", ""],
      ["Black market", ""],
      ["Slave market", ""],
    ]),
  ),
  ...group(
    "port-class",
    names("port", [
      ["Anchorage", ""],
      ["Fishing port", ""],
      ["Harbour", ""],
      ["Naval base", ""],
      ["River port", ""],
      ["Skyport", ""],
    ]),
  ),
  ...group(
    "institution",
    names("institution", [
      ["School", ""],
      ["University", ""],
      ["Library", ""],
      ["Academy of magic", ""],
      ["Archive", ""],
      ["Observatory", ""],
      ["Theatre", ""],
    ]),
  ),
  ...group(
    "magic-site-kind",
    names("magic-site", [
      ["Place of power", ""],
      ["Ritual circle", ""],
      ["Nexus", ""],
      ["Portal", ""],
      ["Forbidden site", ""],
    ]),
  ),
  ...group(
    "prison-security",
    names("prison", [
      ["Holding cell", ""],
      ["Gaol", ""],
      ["Fortress prison", ""],
      ["Oubliette", ""],
      ["Magical prison", ""],
    ]),
  ),
  ...group(
    "burial-kind",
    names("burial", [
      ["Cemetery", ""],
      ["Crypt", ""],
      ["Barrow", ""],
      ["Mausoleum", ""],
      ["Sky burial site", ""],
      ["Sea burial", ""],
      ["Memorial", ""],
    ]),
  ),
  ...group(
    "dwelling-kind",
    names("dwelling", [
      ["Family home", ""],
      ["Manor", ""],
      ["Barracks", ""],
      ["Slum", ""],
      ["Clan hall", ""],
      ["Royal residence", ""],
    ]),
  ),
  ...group(
    "leisure-kind",
    names("leisure", [
      ["Inn", ""],
      ["Tavern", ""],
      ["Bathhouse", ""],
      ["Arena", ""],
      ["Pleasure garden", ""],
      ["Brothel", ""],
    ]),
  ),
  ...group(
    "place-game-role",
    names("place-game", [
      ["Hub", ""],
      ["Dungeon", ""],
      ["Safe zone", ""],
      ["Boss arena", ""],
      ["Quest location", ""],
      ["Fast-travel point", ""],
    ]),
  ),
  // ---- H. Map presence
  ...group(
    "map-tier",
    names("map-tier", [
      ["World", ""],
      ["Continent", ""],
      ["Region", ""],
      ["Locality", ""],
      ["Settlement", ""],
      ["District", ""],
      ["Site", ""],
      ["Room", ""],
    ]),
  ),
  ...group(
    "marker",
    names("marker", [
      ["Castle", ""],
      ["Temple", ""],
      ["Port", ""],
      ["Ruin", ""],
      ["Cave", ""],
      ["City", ""],
      ["Village", ""],
      ["Tower", ""],
      ["Battlefield", ""],
      ["Portal", ""],
    ]),
  ),
  ...group(
    "label-priority",
    names("label", [
      ["Always shown", ""],
      ["Shown from its tier", ""],
      ["Only when hovered", ""],
      ["Hidden", ""],
    ]),
  ),
  ...group(
    "shape",
    names("shape", [
      ["Area", ""],
      ["Line", ""],
      ["Point", ""],
      ["Moving point", ""],
    ]),
  ),
];

export const PLACE_PRESETS: readonly Preset[] = [
  {
    id: "border-fortress-town",
    name: "Border fortress town",
    meaning: "A walled town that guards a frontier.",
    appliesTo: "place",
    blocks: [
      F.settlement,
      "size-town",
      U.fort,
      "defence-stone-walls",
      "order-rough",
      "place-archetype-frontier",
    ],
  },
  {
    id: "pirate-cove",
    name: "Pirate cove",
    meaning: "A hidden anchorage for raiders.",
    appliesTo: "place",
    blocks: [
      F.landform,
      "terrain-coast",
      U.lair,
      U.port,
      "port-anchorage",
      "order-lawless",
      "place-secret-smuggling-cache",
    ],
  },
  {
    id: "dwarven-hold",
    name: "Dwarven hold",
    meaning: "A mountain city of miners behind a citadel.",
    appliesTo: "place",
    blocks: [
      F.settlement,
      "terrain-mountains",
      U.production,
      "economy-mining",
      "defence-citadel",
      "layout-cliff-carved",
    ],
  },
  {
    id: "cathedral-city",
    name: "Cathedral city",
    meaning: "A city that lives around its great church.",
    appliesTo: "place",
    blocks: [F.settlement, "size-city", U.holy, "temple-cathedral", "economy-pilgrimage", "mood-sacred"],
  },
  {
    id: "roadside-inn",
    name: "Roadside inn",
    meaning: "A place to eat and sleep on the road.",
    appliesTo: "place",
    blocks: [F.structure, "structure-hall", U.leisure, "leisure-inn", "access-open"],
  },
  {
    id: "haunted-ruin",
    name: "Haunted ruin",
    meaning: "An abandoned castle no one visits after dark.",
    appliesTo: "place",
    blocks: [
      F.structure,
      "structure-castle",
      "condition-ruined",
      "presence-haunted",
      "mood-eerie",
      "legend-buried-treasure",
    ],
  },
];

/** How a pass, a road or a stretch of land can be crossed through the year. */
export const PASSABILITY = [
  "Open all year",
  "Hard in winter",
  "Closed in winter",
  "Closed in the wet season",
  "Only in the dry season",
  "Closed in summer",
  "Only by special means",
  "Impassable",
];

const f = (
  key: string,
  label: string,
  kind: FieldDef["kind"],
  when: string[],
  sort: number,
  timeVarying = false,
): FieldDef => ({ type: "place", key, label, kind, timeVarying, sort, when });

/** The fields of each form and function's template; each shows once it is picked. */
export const PLACE_FIELDS: readonly FieldDef[] = [
  // Forms
  f("elevation", "Elevation", "text", [F.landform], 30),
  f("area", "Area", "text", [F.landform, F.waterbody], 31),
  {
    ...f("passability", "Passability by season", "choice", [F.landform, F.route], 32),
    options: [...PASSABILITY],
  },
  f("source", "Source", "entry", [F.waterbody], 33),
  f("mouth", "Mouth", "entry", [F.waterbody], 34),
  f("depth", "Depth", "text", [F.waterbody, F.underground], 35),
  f("entrance", "Entrance", "entry", [F.underground], 36, true),
  f("founders", "Founded by", "entry", [F.settlement], 37),
  f("founding_legend", "Founding legend", "text", [F.settlement], 38),
  f("water_source", "Water source", "entry", [F.settlement], 39),
  f("bounds", "Bounded by", "text", [F.district], 40),
  f("commissioned_by", "Commissioned by", "entry", [F.structure], 41),
  f("built_by", "Built by", "entry", [F.structure], 42),
  f("owner", "Owner", "entry", [F.structure, F.mobile, U.leisure], 43, true),
  f("floor_level", "Floor", "text", [F.room], 44),
  f("keys", "Keys held by", "entry", [F.room], 45, true),
  f("endpoints", "Endpoints and waypoints", "text", [F.route], 46, true),
  f("travel_times", "Length and travel times", "text", [F.route], 47),
  f("tolls", "Tolls and upkeep", "text", [F.route], 48, true),
  f("position", "Position", "entry", [F.mobile], 49, true),
  f("home_port", "Home port or range", "entry", [F.mobile], 50, true),
  f("captain", "Captain or leader", "entry", [F.mobile], 51, true),
  f("speed", "Speed, range and what moves it", "text", [F.mobile], 52),
  f("plane_access", "How it is reached", "text", [F.otherworldly], 53),
  f("plane_ruler", "Ruler or owner", "entry", [F.otherworldly], 54, true),
  f("relation_to_world", "Relation to the world", "text", [F.otherworldly], 55),
  // Functions
  f("seat_of", "Seat of", "entry", [U.seat], 60, true),
  f("holy_to", "Holy to", "entry", [U.holy], 61, true),
  f("deity", "Deity honoured", "entry", [U.holy], 62, true),
  f("relics", "Relics kept", "text", [U.holy], 63, true),
  f("garrison", "Garrison", "text", [U.fort], 64, true),
  f("guards", "Guards", "entry", [U.fort], 65, true),
  f("fair_days", "Fair days", "text", [U.market], 66),
  f("waters", "Waters served", "entry", [U.port], 67),
  f("produces", "Produces", "text", [U.production], 68, true),
  f("draws_on", "Resource it draws on", "entry", [U.production], 69),
  f("household_head", "Head of household", "entry", [U.dwelling], 70, true),
  f("residents", "Residents", "text", [U.dwelling], 71, true),
  f("collections", "Collections and works", "text", [U.learning], 72),
  f("tradition", "Magic tradition", "entry", [U.magic], 73, true),
  f("rules_of_use", "Rules of use", "text", [U.magic], 74),
  f("prisoners", "Notable prisoners", "text", [U.justice], 75),
  f("buried_here", "Buried here", "text", [U.burial], 76),
  f("speciality", "House speciality", "text", [U.leisure], 77),
  f("occupants", "Occupants", "text", [U.lair], 78, true),
  f("hoard", "What they guard", "text", [U.lair], 79),
  f("level_range", "Level range and encounters", "text", [U.game], 80),
];
