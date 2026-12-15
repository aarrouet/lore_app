/**
 * Blocks and slots: one system behind every customization.
 *
 * Traditions, tenets, doctrines, laws, personality traits and government options are all the
 * same thing underneath: a **block** picked into a **slot**. A slot belongs to entry types (a
 * culture has an "ethos" slot, a person a "personality" slot) and takes one block or several.
 * Each **pick** is dated, so "monogamous until 1310, then polygamous" is two picks.
 * A **preset** fills several slots at once ("Feudal monarchy").
 *
 * Problems are warnings only: too many picks, two picks in a one-choice slot at once,
 * incompatible blocks together, an unmet requirement, a block on the wrong kind of entry.
 */
import { z } from "zod";
import { RangeSpansSchema } from "./dates.js";
import { type TimeRange, TimeRangeSchema, isValidAt } from "./time.js";
import { group, slot } from "./banks-kit.js";
import { PEOPLE_BLOCKS, PEOPLE_PRESETS, PEOPLE_SLOTS } from "./people-banks.js";
import { PLACE_BLOCKS, PLACE_PRESETS, PLACE_SLOTS } from "./place-banks.js";
import { GROUP_BLOCKS, GROUP_KINDS, GROUP_PRESETS, GROUP_SLOTS } from "./group-banks.js";
import { EVENT_BLOCKS, EVENT_PRESETS, EVENT_SLOTS } from "./event-banks.js";

const Id = z.string().regex(/^[a-z][a-z0-9-]*$/);

export const SlotSchema = z.object({
  id: Id,
  name: z.string().min(1),
  /** Entry types with this slot (sub-types included). */
  appliesTo: z.array(z.string().min(1)).min(1),
  /** Heading the slot is shown under: Pillars, Traditions, Doctrines, Laws... */
  group: z.string().min(1),
  /** One block at a time, or several. */
  mode: z.enum(["one", "many"]),
  /** For "many": a suggested maximum. More is allowed and flagged. */
  softLimit: z.number().int().positive().optional(),
  /** Take blocks from these other slots too (a faith's virtues are personality traits). */
  from: z.array(Id).default([]),
  sort: z.number().int().default(0),
  /**
   * Opens only for entries that pick one of these blocks (a nature or a calling): divine domains
   * for gods, clergy ranks for clergy. Empty: always open.
   */
  when: z.array(Id).default([]),
  /** A level each pick can carry: a skill's tier, a language's fluency, an ambition's status. */
  levels: z.array(z.string().min(1)).default([]),
  /** A writer's note, hidden from in-world views (life archetype, game role). */
  authorOnly: z.boolean().default(false),
  /** What an entry has when it picks nothing here (Mortal for a person's nature). */
  default: Id.optional(),
  /**
   * Picks flow down to children that pick nothing here: a faith takes its religion's doctrines,
   * a village its valley's climate.
   */
  inherit: z.boolean().default(true),
});
export type Slot = z.infer<typeof SlotSchema>;

/**
 * A requirement the app can check: the entry covers (any layer) a place holding one of these
 * blocks (a coast, a waterbody). Old type ids (island, sea) still work; see kindBlocks.
 */
export const RequirementSchema = z.object({
  text: z.string().min(1),
  coversPlaceType: z.array(z.string().min(1)).optional(),
  /** The entry also has one of these blocks picked at the same time (Archmage needs the Mage calling). */
  blocks: z.array(z.string().min(1)).optional(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const BlockSchema = z.object({
  id: Id,
  name: z.string().min(1),
  /** One line saying what it means. */
  meaning: z.string().default(""),
  slot: Id,
  /** A sub-heading inside the slot: realm, combat, societal, regional, ritual... */
  kind: z.string().optional(),
  icon: z.string().optional(),
  requires: RequirementSchema.optional(),
  incompatible: z.array(Id).default([]),
  /** The opposite trait (Brave and Craven); also incompatible. */
  opposite: Id.optional(),
  /** A rule from RULES that later checks use. */
  rule: z.string().optional(),
  /** A wiki page describing the block at length. */
  page: z.string().optional(),
  hidden: z.boolean().default(false),
  /**
   * The entry that defines this option: a faith's clergy ranks, a polity's court offices, a
   * guild's grades. Empty: a world-wide option.
   */
  owner: z.string().optional(),
  /** Offered first when the entry has one of these blocks (Sunlight for the Undead). */
  suggestedWith: z.array(Id).default([]),
});
export type Block = z.infer<typeof BlockSchema>;

export const PickSchema = z.object({
  id: z.string().min(1),
  entry: z.string().min(1),
  slot: Id,
  block: Id,
  note: z.string().optional(),
  /** One of the slot's levels: skilled, fluent, pursuing... */
  level: z.string().optional(),
  valid: TimeRangeSchema.optional(),
  spans: RangeSpansSchema.optional(),
});
export type Pick = z.infer<typeof PickSchema>;

export const PresetSchema = z.object({
  id: Id,
  name: z.string().min(1),
  meaning: z.string().default(""),
  /** The entry type it is meant for. */
  appliesTo: z.string().min(1),
  blocks: z.array(Id).min(1),
});
export type Preset = z.infer<typeof PresetSchema>;

export const BlockDataSchema = z.object({
  slots: z.array(SlotSchema).default([]),
  blocks: z.array(BlockSchema).default([]),
  picks: z.array(PickSchema).default([]),
  presets: z.array(PresetSchema).default([]),
});
export type BlockData = z.infer<typeof BlockDataSchema>;

/** Rules a block can carry. Contradiction notifications (a later step) check them. */
export const RULES: Record<string, string> = {
  "one-spouse": "A person may have at most one spouse at a time",
  "many-wives": "A man may have several wives at once",
  "many-husbands": "A woman may have several husbands at once",
  "concubines-allowed": "Concubines or consorts are accepted",
  "no-close-kin": "No marriage between close kin, cousins included",
  "cousins-allowed": "Cousins may marry, closer kin may not",
  "uncle-niece-allowed": "Marriage up to uncle and niece is accepted",
  "male-rulers-only": "Only men may rule",
  "female-rulers-only": "Only women may rule",
  "no-divorce": "Marriages cannot be dissolved",
  "no-magic": "Practising magic is a crime",
  "same-sex-unions": "Same-sex unions are recognised",
  "needs-reign": "Holds a reign or an office while this lasts",
  "no-spouse": "Has no spouse while this lasts",
  "form-parent": "Sits inside a place of a form it belongs in (a Room in a Structure)",
  "needs-water": "Lies on or by water: a sea, lake or river, or a coast",
};

/* ------------------------------ the library ----------------------------- */

/** Culture banks open on groups of the Culture kind. */
const CULTURE = GROUP_KINDS.culture;

export const DEFAULT_SLOTS: readonly Slot[] = [
  // Culture
  slot(10, "ethos", "Ethos", ["group"], "Pillars", "one", { when: [CULTURE] }),
  slot(11, "martial-custom", "Martial custom", ["group"], "Pillars", "one", { when: [CULTURE] }),
  slot(20, "tradition", "Traditions", ["group"], "Traditions", "many", { softLimit: 5, when: [CULTURE] }),
  slot(30, "marriage-norm", "Marriage", ["group"], "Norms", "one", { when: [CULTURE] }),
  slot(31, "kinship", "Kinship and inheritance", ["group"], "Norms", "one", { when: [CULTURE] }),
  slot(32, "culture-consanguinity", "Closest allowed marriage", ["group"], "Norms", "one", {
    when: [CULTURE],
  }),
  slot(33, "magic-attitude", "Attitude to magic", ["group"], "Norms", "one", { when: [CULTURE] }),
  // Faith
  slot(40, "tenet", "Tenets", ["religion"], "Tenets", "many", { softLimit: 3 }),
  slot(50, "head-of-faith", "Head of faith", ["religion"], "Governance", "one"),
  slot(51, "theism", "Theism", ["religion"], "Doctrines", "one"),
  slot(52, "faith-gender", "Gender", ["religion"], "Doctrines", "one"),
  slot(53, "pluralism", "Attitude to other faiths", ["religion"], "Doctrines", "one"),
  slot(54, "clergy", "Clergy", ["religion"], "Governance", "one"),
  slot(55, "pilgrimage", "Pilgrimage", ["religion"], "Doctrines", "one"),
  slot(56, "marriage-type", "Marriage type", ["religion"], "Doctrines", "one"),
  slot(57, "divorce", "Divorce", ["religion"], "Doctrines", "one"),
  slot(58, "bastardy", "Children born outside marriage", ["religion"], "Doctrines", "one"),
  slot(59, "faith-consanguinity", "Closest allowed marriage", ["religion"], "Doctrines", "one"),
  slot(60, "virtue", "Virtues", ["religion"], "Virtues and sins", "many", {
    softLimit: 3,
    from: ["personality"],
  }),
  slot(61, "sin", "Sins", ["religion"], "Virtues and sins", "many", { softLimit: 3, from: ["personality"] }),
  slot(62, "faith-organisation", "Organisation", ["religion"], "Governance", "one"),
  slot(63, "clergy-appointment", "Who makes the clergy", ["religion"], "Governance", "one"),
  // Polity laws
  slot(80, "succession-order", "Succession order", ["polity"], "Laws", "one"),
  slot(81, "succession-gender", "Succession gender", ["polity"], "Laws", "one"),
  slot(82, "authority", "Authority", ["polity"], "Laws", "one"),
  slot(83, "marriage-law", "Marriage law", ["polity"], "Laws", "one"),
  slot(84, "magic-law", "Magic law", ["polity"], "Laws", "one"),
  slot(85, "servitude", "Slavery and serfdom", ["polity"], "Laws", "one"),
  slot(86, "religion-law", "Religion law", ["polity"], "Laws", "one"),
  // Government types
  slot(90, "government-family", "Family", ["government"], "Government", "one"),
  slot(91, "ruler-selection", "How the ruler is chosen", ["government"], "Government", "one"),
  slot(92, "power-structure", "Power structure", ["government"], "Government", "one"),
  ...PEOPLE_SLOTS,
  ...PLACE_SLOTS,
  ...GROUP_SLOTS,
  ...EVENT_SLOTS,
];

const coast = { text: "Covers an island or a sea", coversPlaceType: ["terrain-coast", "form-waterbody"] };

export const DEFAULT_BLOCKS: readonly Block[] = [
  // ---- Culture: ethos
  ...group("ethos", [
    ["ethos-warlike", "Warlike", "Glory is won with a blade, and peace is the pause between wars."],
    ["ethos-courtly", "Courtly", "Manners, patronage and display decide who rises."],
    ["ethos-communal", "Communal", "The village and the clan come before any one person."],
    ["ethos-egalitarian", "Egalitarian", "Birth matters less than deeds; anyone may speak."],
    ["ethos-inventive", "Inventive", "Every problem has a cleverer answer waiting to be built."],
    ["ethos-spiritual", "Spiritual", "Life is lived for the gods and the world beyond."],
    ["ethos-stoic", "Stoic", "Endure, waste nothing, complain to no one."],
    ["ethos-mercantile", "Mercantile", "Wealth is a virtue and a deal a kind of friendship."],
    ["ethos-scholarly", "Scholarly", "Knowledge is the highest rank one can hold."],
  ]),
  // ---- Culture: martial custom
  ...group("martial-custom", [
    ["martial-men-only", "Men only", "Only men bear arms and lead armies."],
    ["martial-men-preferred", "Men preferred", "Women may fight, but command usually falls to men."],
    ["martial-anyone", "Anyone", "Whoever can fight may fight and lead."],
    ["martial-women-preferred", "Women preferred", "War is mostly women's work."],
    ["martial-women-only", "Women only", "Only women bear arms."],
  ]),
  // ---- Culture: traditions
  ...group(
    "tradition",
    [
      ["trad-chivalry", "Code of chivalry", "Knights are bound by vows of courage, loyalty and courtesy."],
      ["trad-elective-chiefs", "Chosen chiefs", "Leaders are raised by acclaim of the free warriors."],
      ["trad-hereditary-offices", "Offices by birth", "Court posts pass from parent to child."],
      ["trad-legalism", "Love of law", "Disputes go to written law and learned judges."],
      ["trad-tribal-unity", "Tribal unity", "Clans settle feuds among themselves before facing outsiders."],
      ["trad-city-pride", "City pride", "Loyalty belongs first to one's city and its charter."],
      ["trad-bureaucrats", "Clerks and seals", "A trained class of officials keeps records of everything."],
      ["trad-hospitable-rulers", "Open halls", "A lord's table is open to any traveller."],
    ],
    "realm",
  ),
  ...group(
    "tradition",
    [
      ["trad-horse-lords", "Horse lords", "Children ride before they walk; armies move on horseback."],
      ["trad-shieldwall", "Shield wall", "Battles are won by standing together and not breaking."],
      [
        "trad-raiders",
        "Raiders",
        "Swift raids for loot and captives are an honoured trade.",
        { incompatible: ["trad-pacifists"] },
      ],
      ["trad-archers", "Famed archers", "Every free man practises with the bow."],
      ["trad-siege-masters", "Siege masters", "Walls are a puzzle to be solved with engines and patience."],
      ["trad-mercenaries", "Swords for hire", "Young warriors serve foreign lords for pay."],
      [
        "trad-pacifists",
        "Peacekeepers",
        "Violence shames the one who uses it first.",
        { incompatible: ["trad-raiders"] },
      ],
      ["trad-duelling", "Duelling", "Insults are settled one to one, with witnesses."],
    ],
    "combat",
  ),
  ...group(
    "tradition",
    [
      ["trad-storytellers", "Storytellers", "History lives in songs and long tales told by night."],
      ["trad-patrons", "Patrons of the arts", "The rich compete to fund painters, poets and builders."],
      ["trad-merchant-guilds", "Merchant guilds", "Trades are organised into guilds with their own courts."],
      ["trad-hospitality", "Sacred hospitality", "A guest under one's roof may not be harmed."],
      ["trad-blood-feuds", "Blood feuds", "A wrong to one is a wrong to the whole family, until avenged."],
      ["trad-scholars", "Halls of learning", "Schools and libraries are a matter of pride."],
      ["trad-ascetics", "Plain living", "Luxury is suspect; simple dress and food are admired."],
      ["trad-feasting", "Great feasts", "Alliances are sealed at long, generous meals."],
      ["trad-matchmakers", "Matchmakers", "Marriages are arranged by families with great care."],
      ["trad-written-records", "Keepers of records", "Births, deaths and deeds are written down."],
      ["trad-wanderers", "Wanderers", "Young people travel far before settling down."],
      ["trad-craftsmen", "Master crafters", "Fine work in metal, wood or cloth is the culture's pride."],
    ],
    "societal",
  ),
  ...group(
    "tradition",
    [
      [
        "trad-seafarers",
        "Seafarers",
        "Born on the water; their ships go where others' cannot.",
        { requires: coast },
      ],
      [
        "trad-highlanders",
        "Highlanders",
        "Hardy people at home in steep valleys and high passes.",
        {
          requires: { text: "Covers a mountain range", coversPlaceType: ["terrain-mountains"] },
        },
      ],
      [
        "trad-forest-folk",
        "Forest folk",
        "The woods are home, larder and fortress.",
        {
          requires: { text: "Covers a forest", coversPlaceType: ["terrain-forest"] },
        },
      ],
      [
        "trad-desert-travellers",
        "Desert travellers",
        "They know the wells, the stars and the dunes.",
        {
          requires: { text: "Covers a desert", coversPlaceType: ["terrain-desert"] },
        },
      ],
      [
        "trad-river-people",
        "River people",
        "Trade, farming and war follow the great rivers.",
        {
          requires: { text: "Covers a river", coversPlaceType: ["form-waterbody"] },
        },
      ],
      [
        "trad-island-kin",
        "Island kin",
        "Every island is a family, and the sea their road.",
        { requires: coast },
      ],
      ["trad-city-builders", "City builders", "Stone towns, planned streets and great walls."],
      ["trad-farmers", "Tillers of the land", "Wealth is measured in fields and harvests."],
    ],
    "regional",
  ),
  ...group(
    "tradition",
    [
      ["trad-ancestor-rites", "Ancestor rites", "The dead are fed and consulted at every family event."],
      ["trad-coming-of-age", "Coming-of-age trials", "Youths prove themselves before they count as adults."],
      [
        "trad-seasonal-festivals",
        "Seasonal festivals",
        "Sowing and harvest are marked by days of celebration.",
      ],
      ["trad-funeral-games", "Funeral games", "Great people are buried with contests in their honour."],
      ["trad-sacred-oaths", "Sacred oaths", "An oath sworn before witnesses binds beyond death."],
      ["trad-pilgrim-roads", "Pilgrim roads", "Journeys to holy places shape the calendar."],
    ],
    "ritual",
  ),
  // ---- Culture: norms
  ...group("marriage-norm", [
    ["norm-monogamy", "Monogamy", "One spouse at a time.", { rule: "one-spouse" }],
    ["norm-polygyny", "Polygyny", "A man may have several wives.", { rule: "many-wives" }],
    ["norm-polyandry", "Polyandry", "A woman may have several husbands.", { rule: "many-husbands" }],
    ["norm-group-marriage", "Group marriage", "Households of several spouses on both sides."],
    [
      "norm-concubinage",
      "Monogamy with concubines",
      "One spouse, with accepted concubines.",
      {
        rule: "concubines-allowed",
      },
    ],
  ]),
  ...group("kinship", [
    ["kin-patrilineal", "Patrilineal", "Family and inheritance pass through the father."],
    ["kin-matrilineal", "Matrilineal", "Family and inheritance pass through the mother."],
    ["kin-bilateral", "Bilateral", "Both parents' lines count alike."],
  ]),
  ...group("culture-consanguinity", [
    ["cul-no-close-kin", "No close kin", "Cousins and closer may not marry.", { rule: "no-close-kin" }],
    ["cul-cousins", "Cousins allowed", "Cousins may marry; closer kin may not.", { rule: "cousins-allowed" }],
    [
      "cul-uncle-niece",
      "Uncle and niece allowed",
      "Marriage within the family is accepted up to uncle and niece.",
      {
        rule: "uncle-niece-allowed",
      },
    ],
    ["cul-unrestricted", "Unrestricted", "No kinship bars a marriage."],
  ]),
  ...group("magic-attitude", [
    ["magic-revered", "Revered", "Those with power are honoured and sought out."],
    ["magic-accepted", "Accepted", "Magic is a craft like any other."],
    ["magic-distrusted", "Distrusted", "Magic is tolerated but watched."],
    ["magic-feared", "Feared", "Wielders are shunned and blamed for misfortune."],
    ["magic-forbidden", "Forbidden", "Magic is a crime against people and gods.", { rule: "no-magic" }],
  ]),
  // ---- Faith: tenets
  ...group("tenet", [
    ["tenet-monasticism", "Monasticism", "Some withdraw from the world to pray and work in communities."],
    ["tenet-sacred-journeys", "Sacred journeys", "Visiting holy places washes away wrongs."],
    ["tenet-ancestor-worship", "Ancestor worship", "The honoured dead watch over the living."],
    ["tenet-sacred-violence", "Holy war", "Fighting for the faith is the highest service."],
    ["tenet-nature", "Communion with nature", "The divine lives in rivers, trees and beasts."],
    ["tenet-sacred-lies", "Hidden truths", "The faithful may hide their faith to survive."],
    ["tenet-sacrifice", "Ritual sacrifice", "Gifts of blood keep the world in balance."],
    ["tenet-prophecy", "Prophecy", "The gods speak through seers, and their words come true."],
    ["tenet-charity", "Duty of charity", "Giving to the poor is owed, not chosen."],
    ["tenet-scripture", "Rule of scripture", "Every question is answered by the holy text."],
    ["tenet-grace", "Salvation by grace", "No deed earns salvation; it is a gift."],
    ["tenet-predestination", "Predestination", "Who is saved was decided before birth."],
    ["tenet-asceticism", "Asceticism", "Denying the body frees the soul."],
    ["tenet-mendicants", "Wandering preachers", "Holy people beg and preach on the roads."],
    ["tenet-divine-kingship", "Divine kingship", "The ruler is chosen by, or descended from, the gods."],
    [
      "tenet-pacifism",
      "Peace above all",
      "Taking life is the gravest sin.",
      { incompatible: ["tenet-sacred-violence"] },
    ],
    ["tenet-reincarnation", "Rebirth", "Souls return in new bodies according to their deeds."],
    ["tenet-ritual-purity", "Ritual purity", "Washing, fasting and diet keep the faithful clean."],
    ["tenet-mysteries", "Mysteries", "The deepest teachings are revealed only to initiates."],
    ["tenet-sanctity-of-learning", "Sanctity of learning", "Study of the world is a form of worship."],
    ["tenet-communal-worship", "Communal worship", "The faithful must gather to pray together."],
    ["tenet-saints", "Veneration of saints", "Holy men and women intercede for the living."],
    ["tenet-sacraments", "Sacraments", "Rites such as baptism and communion carry grace."],
    ["tenet-sacred-law", "Sacred law", "Revealed law rules daily life, from food to trade to inheritance."],
    ["tenet-meditation", "Meditation", "Stilling the mind is the road to truth."],
    ["tenet-sabbath", "Holy day of rest", "One day each week belongs to the divine."],
    ["tenet-messianism", "Awaited redeemer", "A saviour or hidden guide will come to set the world right."],
    ["tenet-esotericism", "Hidden meaning", "Scripture has an inner sense known to the initiated."],
    ["tenet-sacred-fire", "Sacred fire", "Fire is pure, and it is kept burning in the temples."],
    [
      "tenet-harmony",
      "Harmony with heaven",
      "Right ritual and right conduct keep the world in tune with heaven.",
    ],
    ["tenet-divination", "Divination", "Oracles, omens and lots reveal the will of the gods."],
    [
      "tenet-equality",
      "Equality of believers",
      "All believers stand equal before the divine, whatever their birth.",
    ],
    [
      "tenet-iconoclasm",
      "Against images",
      "Pictures of the divine are forbidden.",
      { incompatible: ["tenet-saints"] },
    ],
    ["tenet-dietary-laws", "Dietary laws", "Some foods are forbidden, and others reserved for feasts."],
  ]),
  // ---- Faith: doctrines
  ...group("head-of-faith", [
    ["hof-none", "No head", "No single person speaks for the faith."],
    ["hof-spiritual", "Spiritual head", "A high priest leads the faith from a holy seat."],
    ["hof-temporal", "Temporal head", "A ruler is also head of the faith."],
  ]),
  ...group("theism", [
    ["theism-mono", "Monotheist", "There is one god."],
    ["theism-dual", "Dualist", "Two powers, good and evil, contend for the world."],
    ["theism-poly", "Polytheist", "Many gods, each with a domain."],
    ["theism-animist", "Animist", "Spirits live in all things."],
    ["theism-none", "Non-theist", "A path or a law, without gods."],
  ]),
  ...group("faith-gender", [
    ["fg-male", "Male dominated", "Men lead worship and the household.", { rule: "male-rulers-only" }],
    ["fg-equal", "Equal", "Men and women stand alike before the gods."],
    [
      "fg-female",
      "Female dominated",
      "Women lead worship and the household.",
      { rule: "female-rulers-only" },
    ],
  ]),
  ...group("pluralism", [
    ["plural-fundamentalist", "Fundamentalist", "Other faiths are error to be stamped out."],
    ["plural-righteous", "Righteous", "Other faiths are wrong, but may be lived with."],
    ["plural-pluralist", "Pluralist", "Many roads lead to the divine."],
  ]),
  ...group("clergy", [
    ["clergy-celibate", "Celibate clergy", "Priests may not marry."],
    ["clergy-married", "Married clergy", "Priests may marry and have families."],
    ["clergy-hereditary", "Priestly families", "The priesthood passes from parent to child."],
    ["clergy-none", "No clergy", "There are no priests; believers lead their own rites."],
  ]),
  ...group("faith-organisation", [
    [
      "org-episcopal",
      "Bishops and dioceses",
      "Bishops govern dioceses under archbishops, patriarchs or a pope.",
    ],
    ["org-presbyterian", "Elders and synods", "Each church is ruled by elders, gathered in regional synods."],
    ["org-congregational", "Self-governing congregations", "Each congregation runs its own affairs."],
    [
      "org-scholars",
      "Scholars and jurists",
      "No church: learned scholars interpret the law and lead by reputation.",
    ],
    [
      "org-sangha",
      "Monastic community",
      "Monks and nuns under a common rule carry the faith; lay people support them.",
    ],
    [
      "org-temples",
      "Temple priesthoods",
      "Each temple has its own priests, often under a ruler's patronage.",
    ],
    ["org-state-cult", "State cult", "The state runs the great rites; officials and rulers are the priests."],
    [
      "org-lineages",
      "Masters and lineages",
      "Authority passes from teacher to student in lines of transmission.",
    ],
    [
      "org-inspired-leader",
      "Inspired leadership",
      "A living leader with divine authority guides the faithful.",
    ],
    [
      "org-household",
      "Household and village rites",
      "Rites are kept at home and in the village; there is no hierarchy.",
    ],
  ]),
  ...group("clergy-appointment", [
    [
      "appoint-hierarchy",
      "By the hierarchy",
      "Superiors ordain the clergy and send them where they are needed.",
    ],
    ["appoint-ruler", "By the ruler", "Kings or emperors name bishops and priests."],
    ["appoint-community", "By the congregation", "The faithful choose and call their own ministers."],
    ["appoint-birth", "By birth", "Priesthood passes in certain families or castes."],
    [
      "appoint-learning",
      "By learning",
      "Anyone with the right training and the recognition of peers may lead.",
    ],
    ["appoint-master", "By a master", "A teacher ordains or authorises the student."],
    ["appoint-none", "No clergy", "There are no ordained clergy; any believer may lead the rites."],
  ]),
  ...group("pilgrimage", [
    ["pilgrimage-forbidden", "Forbidden", "Holiness is everywhere; journeys are vanity."],
    ["pilgrimage-encouraged", "Encouraged", "Visiting holy places is good for the soul."],
    ["pilgrimage-local", "Local rites", "Shrines are near home; no long journeys."],
    ["pilgrimage-required", "Required once", "Every believer who can must go once in a lifetime."],
  ]),
  ...group("marriage-type", [
    ["mt-monogamous", "Monogamous", "One spouse at a time.", { rule: "one-spouse" }],
    ["mt-polygamous", "Polygamous", "Several spouses are allowed.", { rule: "many-wives" }],
    [
      "mt-concubines",
      "Consorts and concubines",
      "One spouse, with accepted consorts.",
      { rule: "concubines-allowed" },
    ],
  ]),
  ...group("divorce", [
    ["divorce-forbidden", "Forbidden", "What the gods joined no one may part.", { rule: "no-divorce" }],
    ["divorce-approval", "Needs approval", "A priest or court must allow it."],
    ["divorce-allowed", "Always allowed", "Either spouse may end the marriage."],
  ]),
  ...group("bastardy", [
    ["bastardy-none", "No such status", "All children are equal, whoever their parents."],
    ["bastardy-legitimisable", "Can be legitimised", "A child born outside marriage can be made legitimate."],
    ["bastardy-never", "Never legitimate", "A child born outside marriage stays so for life."],
  ]),
  ...group("faith-consanguinity", [
    ["faith-no-close-kin", "No close kin", "Cousins and closer may not marry.", { rule: "no-close-kin" }],
    ["faith-cousins", "Cousins allowed", "Cousins may marry.", { rule: "cousins-allowed" }],
    [
      "faith-uncle-niece",
      "Uncle and niece allowed",
      "Marriage up to uncle and niece.",
      { rule: "uncle-niece-allowed" },
    ],
    ["faith-unrestricted", "Unrestricted", "No kinship bars a marriage."],
  ]),
  // ---- Person: personality (with opposites)
  ...group("personality", [
    ["brave", "Brave", "Faces danger without flinching.", { opposite: "craven" }],
    ["craven", "Craven", "Avoids danger whenever possible.", { opposite: "brave" }],
    ["calm", "Calm", "Hard to anger or hurry.", { opposite: "wrathful" }],
    ["wrathful", "Wrathful", "Quick to anger and slow to forgive.", { opposite: "calm" }],
    ["chaste", "Chaste", "Restrains desire.", { opposite: "lustful" }],
    ["lustful", "Lustful", "Follows desire.", { opposite: "chaste" }],
    ["content", "Content", "Happy with what they have.", { opposite: "ambitious" }],
    ["ambitious", "Ambitious", "Always reaching for more.", { opposite: "content" }],
    ["diligent", "Diligent", "Works hard and finishes what they start.", { opposite: "lazy" }],
    ["lazy", "Lazy", "Avoids effort.", { opposite: "diligent" }],
    ["generous", "Generous", "Gives freely.", { opposite: "greedy" }],
    ["greedy", "Greedy", "Hoards and grasps.", { opposite: "generous" }],
    ["gregarious", "Gregarious", "Seeks company.", { opposite: "shy" }],
    ["shy", "Shy", "Avoids crowds and attention.", { opposite: "gregarious" }],
    ["honest", "Honest", "Says what is true.", { opposite: "deceitful" }],
    ["deceitful", "Deceitful", "Lies when it serves.", { opposite: "honest" }],
    ["humble", "Humble", "Thinks little of their own worth.", { opposite: "arrogant" }],
    ["arrogant", "Arrogant", "Thinks a great deal of their own worth.", { opposite: "humble" }],
    ["just", "Just", "Treats people by the rules.", { opposite: "arbitrary" }],
    ["arbitrary", "Arbitrary", "Follows whim over rules.", { opposite: "just" }],
    ["patient", "Patient", "Waits for the right moment.", { opposite: "impatient" }],
    ["impatient", "Impatient", "Wants it now.", { opposite: "patient" }],
    ["temperate", "Temperate", "Moderate in food and drink.", { opposite: "gluttonous" }],
    ["gluttonous", "Gluttonous", "Eats and drinks too much.", { opposite: "temperate" }],
    ["trusting", "Trusting", "Believes others mean well.", { opposite: "paranoid" }],
    ["paranoid", "Paranoid", "Sees plots everywhere.", { opposite: "trusting" }],
    ["zealous", "Zealous", "Lives for the faith.", { opposite: "cynical" }],
    ["cynical", "Cynical", "Doubts the faith and its servants.", { opposite: "zealous" }],
    ["compassionate", "Compassionate", "Feels for others.", { opposite: "callous" }],
    ["callous", "Callous", "Indifferent to suffering.", { opposite: "compassionate" }],
    ["forgiving", "Forgiving", "Lets wrongs go.", { opposite: "vengeful" }],
    ["vengeful", "Vengeful", "Never forgets a wrong.", { opposite: "forgiving" }],
    ["stubborn", "Stubborn", "Will not change their mind.", { opposite: "fickle" }],
    ["fickle", "Fickle", "Changes their mind often.", { opposite: "stubborn" }],
    ["eccentric", "Eccentric", "Odd in habits and tastes."],
    ["cruel", "Cruel", "Enjoys others' pain.", { opposite: "kind" }],
    ["kind", "Kind", "Gentle with the weak.", { opposite: "cruel" }],
  ]),
  ...group("congenital", [
    ["beautiful", "Beautiful", "Striking looks, often passed to children."],
    ["homely", "Homely", "Plain looks."],
    ["genius", "Genius", "Remarkable intelligence."],
    ["quick", "Quick", "Sharp wits."],
    ["slow", "Slow", "Learns with difficulty."],
    ["strong", "Strong", "Great physical strength."],
    ["frail", "Frail", "Weak in body."],
    ["giant", "Giant", "Unusually tall."],
    ["dwarfism", "Short stature", "Unusually short."],
    ["fertile", "Fertile", "Has children easily."],
    ["sterile", "Sterile", "Cannot have children."],
    ["long-lived", "Long-lived", "Ages slowly; the family lives long."],
  ]),
  ...group("education", [
    ["edu-diplomacy", "Diplomat's education", "Trained in languages, law and negotiation."],
    ["edu-martial", "Soldier's education", "Trained in arms, tactics and command."],
    ["edu-stewardship", "Steward's education", "Trained in accounts, estates and administration."],
    ["edu-intrigue", "Courtier's education", "Trained in secrets, flattery and plots."],
    ["edu-learning", "Scholar's education", "Trained in letters, science and theology."],
  ]),
  ...group("lifestyle", [
    ["life-scholar", "Scholar", "Reads and writes for its own sake."],
    ["life-duellist", "Duellist", "Fights for honour and sport."],
    ["life-hunter", "Hunter", "Spends days in the field with hounds and hawks."],
    ["life-pilgrim", "Pilgrim", "Has travelled to holy places."],
    ["life-poet", "Poet", "Writes verse."],
    ["life-patron", "Patron", "Funds artists, builders and scholars."],
    ["life-mystic", "Mystic", "Seeks visions and hidden truths."],
    ["life-reveler", "Reveller", "Lives for feasts and parties."],
    ["life-strategist", "Strategist", "Studies war as an art."],
    ["life-architect", "Builder", "Plans and raises great buildings."],
  ]),
  ...group("health", [
    ["wounded", "Wounded", "Carries a recent injury."],
    ["maimed", "Maimed", "Has lost a limb or an eye."],
    ["ill", "Ill", "Suffers from a passing sickness."],
    ["chronic-illness", "Chronic illness", "Lives with a lasting sickness."],
    ["blind", "Blind", "Cannot see."],
    ["lunatic", "Troubled mind", "Suffers from fits of madness."],
    ["melancholic", "Melancholic", "Prone to deep sadness."],
    ["scarred", "Scarred", "Marked by old wounds."],
  ]),
  // ---- Polity laws
  ...group("succession-order", [
    ["succ-primogeniture", "Primogeniture", "The eldest child inherits everything."],
    ["succ-ultimogeniture", "Ultimogeniture", "The youngest child inherits everything."],
    ["succ-seniority", "Seniority", "The eldest member of the house inherits."],
    ["succ-partition", "Partition", "The realm is split among the children."],
    ["succ-high-partition", "High partition", "The eldest gets the main title, the others the rest."],
    ["succ-elective", "Elective", "Electors choose the next ruler."],
    ["succ-appointment", "Appointment", "The ruler or an overlord names the successor."],
    ["succ-tanistry", "Tanistry", "The family chooses its most able member."],
  ]),
  ...group("succession-gender", [
    ["sg-male-only", "Male only", "Only men may inherit.", { rule: "male-rulers-only" }],
    ["sg-male-preference", "Male preference", "Women inherit when no man can."],
    ["sg-equal", "Equal", "Gender plays no part."],
    ["sg-female-preference", "Female preference", "Men inherit when no woman can."],
    ["sg-female-only", "Female only", "Only women may inherit.", { rule: "female-rulers-only" }],
  ]),
  ...group("authority", [
    ["auth-low", "Low", "The ruler needs the great families' consent for almost everything."],
    ["auth-limited", "Limited", "The ruler governs, but within custom and councils."],
    ["auth-high", "High", "The ruler can imprison, tax and revoke with few checks."],
    ["auth-absolute", "Absolute", "The ruler's will is law."],
  ]),
  ...group("marriage-law", [
    ["ml-follows-faith", "Follows the faith", "Marriage is whatever the state faith allows."],
    ["ml-monogamy", "Monogamy enforced", "One spouse, by law.", { rule: "one-spouse" }],
    ["ml-polygamy", "Polygamy allowed", "Several spouses are legal.", { rule: "many-wives" }],
    [
      "ml-same-sex",
      "Same-sex unions allowed",
      "Unions of any two adults are recognised.",
      { rule: "same-sex-unions" },
    ],
  ]),
  ...group("magic-law", [
    ["mlaw-free", "Free", "Anyone may practise."],
    ["mlaw-licensed", "Licensed", "Practitioners need a licence."],
    ["mlaw-restricted", "Restricted to a group", "Only one order or class may practise."],
    ["mlaw-forbidden", "Forbidden", "Practising magic is a crime.", { rule: "no-magic" }],
    ["mlaw-death", "Punished by death", "Practising magic is a capital crime.", { rule: "no-magic" }],
  ]),
  ...group("servitude", [
    ["serv-allowed", "Allowed", "Slavery or serfdom is legal."],
    ["serv-restricted", "Restricted", "Allowed only for some people or some crimes."],
    ["serv-abolished", "Abolished", "No one may be owned or bound to the land."],
  ]),
  ...group("religion-law", [
    ["rl-enforced", "State faith enforced", "Other faiths are punished."],
    ["rl-tolerance", "Tolerance", "Other faiths may worship, with limits."],
    ["rl-freedom", "Freedom of belief", "Everyone believes as they choose."],
  ]),
  // ---- Government types
  ...group("government-family", [
    ["gov-monarchy", "Monarchy", "One ruler for life."],
    ["gov-republic", "Republic", "Rulers chosen for a term among citizens."],
    ["gov-theocracy", "Theocracy", "Priests rule in the name of the gods."],
    ["gov-tribal", "Tribal", "Chiefs and elders lead kin groups."],
    ["gov-clan", "Clan", "Great families share power among themselves."],
    ["gov-nomadic", "Nomadic", "A ruler of moving herds and peoples."],
    ["gov-administrative", "Administrative", "A bureaucratic empire run by appointed governors."],
    ["gov-oligarchy", "Oligarchy", "A few rich families rule."],
    ["gov-magocracy", "Magocracy", "Those with the most power rule."],
    ["gov-military", "Military rule", "The army rules."],
    ["gov-collective", "Collective", "A hive or council where no one rules alone."],
    ["gov-anarchy", "Anarchy", "No ruler is recognised."],
  ]),
  ...group("ruler-selection", [
    ["sel-hereditary", "Hereditary", "The crown passes in the family."],
    ["sel-elective", "Elective", "Electors choose the ruler."],
    ["sel-appointed", "Appointed", "Someone above names the ruler."],
    ["sel-merit", "Meritocratic", "Exams or trials decide."],
    ["sel-conquest", "Conquest", "Whoever takes power holds it."],
    ["sel-divine", "Divine sign", "The gods show who will rule."],
    ["sel-lot", "Lot", "Rulers are drawn by lot."],
    ["sel-magic", "Magical selection", "A spell, an artifact or a trial of power chooses."],
  ]),
  ...group("power-structure", [
    ["ps-centralised", "Centralised", "The capital decides; governors obey."],
    ["ps-feudal", "Feudal", "Land is given in return for service."],
    ["ps-confederal", "Confederal", "Members keep their own rule and meet for common matters."],
    ["ps-bureaucratic", "Bureaucratic", "Appointed governors rotate; offices are not inherited."],
  ]),
  ...PEOPLE_BLOCKS,
  ...PLACE_BLOCKS,
  ...GROUP_BLOCKS,
  ...EVENT_BLOCKS,
];

export const DEFAULT_PRESETS: readonly Preset[] = [
  {
    id: "feudal-monarchy",
    name: "Feudal monarchy",
    meaning: "A hereditary king rules through vassals who owe service for their land.",
    appliesTo: "government",
    blocks: ["gov-monarchy", "sel-hereditary", "ps-feudal"],
  },
  {
    id: "absolute-monarchy",
    name: "Absolute monarchy",
    meaning: "A hereditary king rules through appointed officials.",
    appliesTo: "government",
    blocks: ["gov-monarchy", "sel-hereditary", "ps-centralised"],
  },
  {
    id: "elective-monarchy",
    name: "Elective monarchy",
    meaning: "Great lords or princes choose the monarch.",
    appliesTo: "government",
    blocks: ["gov-monarchy", "sel-elective", "ps-confederal"],
  },
  {
    id: "merchant-republic",
    name: "Merchant republic",
    meaning: "Rich families elect a head of state for life or a term.",
    appliesTo: "government",
    blocks: ["gov-oligarchy", "sel-elective", "ps-centralised"],
  },
  {
    id: "theocracy",
    name: "Theocracy",
    meaning: "The head of the faith also rules the land.",
    appliesTo: "government",
    blocks: ["gov-theocracy", "sel-elective", "ps-centralised"],
  },
  {
    id: "imperial-bureaucracy",
    name: "Imperial bureaucracy",
    meaning: "An emperor governs through trained officials and rotating governors.",
    appliesTo: "government",
    blocks: ["gov-administrative", "sel-hereditary", "ps-bureaucratic"],
  },
  {
    id: "tribal-chiefdom",
    name: "Tribal chiefdom",
    meaning: "Free warriors raise a chief from the leading families.",
    appliesTo: "government",
    blocks: ["gov-tribal", "sel-elective", "ps-confederal"],
  },
  {
    id: "church-hierarchy",
    name: "Church with a high priest",
    meaning: "One god, a spiritual head, celibate priests and monks.",
    appliesTo: "religion",
    blocks: ["hof-spiritual", "theism-mono", "clergy-celibate", "tenet-monasticism", "mt-monogamous"],
  },
  {
    id: "mystery-cult",
    name: "Mystery cult",
    meaning: "Many gods, secret rites revealed to initiates, no single head.",
    appliesTo: "religion",
    blocks: ["hof-none", "theism-poly", "tenet-mysteries", "plural-pluralist"],
  },
  {
    id: "feudal-culture",
    name: "Courtly feudal culture",
    meaning: "Knights, manners, and inheritance through the father.",
    appliesTo: "group",
    blocks: ["ethos-courtly", "martial-men-only", "trad-chivalry", "norm-monogamy", "kin-patrilineal"],
  },
  ...PEOPLE_PRESETS,
  ...PLACE_PRESETS,
  ...GROUP_PRESETS,
  ...EVENT_PRESETS,
];

/* ------------------------------- the checks ----------------------------- */

export interface BlockIssue {
  code:
    | "unknown-block"
    | "unknown-slot"
    | "wrong-slot"
    | "wrong-type"
    | "two-in-one"
    | "over-limit"
    | "incompatible"
    | "requirement-unmet"
    | "closed-slot"
    | "outside-life"
    | "unknown-level"
    | "rule-broken";
  /** The pick concerned. */
  pick: string;
  entry: string;
  message: string;
  at?: number;
}

/** Can this block go in this slot: its own slot, or one the slot takes blocks from? */
export function fitsSlot(block: Block, slot: Slot): boolean {
  return block.slot === slot.id || slot.from.includes(block.slot);
}

/**
 * The blocks an entry holds at any date, with each slot's default where it picks nothing
 * (a person with no nature is Mortal).
 */
export function heldBlocks(slots: readonly Slot[], picks: readonly Pick[]): Set<string> {
  const held = new Set(picks.map((p) => p.block));
  const used = new Set(picks.map((p) => p.slot));
  for (const s of slots) if (s.default && !used.has(s.id)) held.add(s.default);
  return held;
}

/** Is the slot open for an entry holding these blocks: no condition, or one of its openers held. */
export function slotIsOpen(slot: Slot, held: ReadonlySet<string>): boolean {
  return !slot.when?.length || slot.when.some((b) => held.has(b));
}

/**
 * Problems with picks. All are warnings: unmet requirements are shown, never blocking.
 * `covers(entry, placeTypes, range)` answers whether the entry covers a place of those types
 * during the range (undefined skips the requirement check). `rule(entry, rule, range)` checks a
 * block's rule against the rest of the world (a vow of celibacy and a spouse) and returns what
 * is wrong, if anything.
 */
export function checkPicks(
  data: BlockData,
  info: (id: string) => { type: string; title: string; time?: TimeRange | null } | undefined,
  typeIsA: (type: string, ancestor: string) => boolean,
  covers?: (entry: string, placeTypes: string[], range: TimeRange) => boolean | undefined,
  rule?: (entry: string, rule: string, range: TimeRange) => string | undefined,
): BlockIssue[] {
  const issues: BlockIssue[] = [];
  const slots = new Map(data.slots.map((s) => [s.id, s]));
  const blocks = new Map(data.blocks.map((b) => [b.id, b]));
  // A change typed as "..1500" then "1500.." happens during 1500: for overlaps, a pick ends
  // where the day or year typed as its end begins.
  const range = (p: Pick, entry: string): TimeRange => {
    const life = info(entry)?.time;
    const end = p.spans?.end ? p.spans.end.start : p.valid?.end;
    return {
      start: Math.max(p.valid?.start ?? -Infinity, life?.start ?? -Infinity),
      end: Math.min(end ?? Infinity, life?.end ?? Infinity),
    } as TimeRange;
  };
  const fin = (n: number | null) => (n === null || !Number.isFinite(n) ? null : n);
  const overlap = (a: TimeRange, b: TimeRange) =>
    (a.start ?? -Infinity) < (b.end ?? Infinity) && (b.start ?? -Infinity) < (a.end ?? Infinity);

  const byEntry = new Map<string, Pick[]>();
  for (const p of data.picks) byEntry.set(p.entry, [...(byEntry.get(p.entry) ?? []), p]);

  for (const [entry, picks] of byEntry) {
    const e = info(entry);
    if (!e) continue;
    const ok: { p: Pick; b: Block; s: Slot; r: TimeRange }[] = [];
    for (const p of picks) {
      const s = slots.get(p.slot);
      const b = blocks.get(p.block);
      if (!s) {
        issues.push({ code: "unknown-slot", pick: p.id, entry, message: `No slot "${p.slot}"` });
        continue;
      }
      if (!b) {
        issues.push({ code: "unknown-block", pick: p.id, entry, message: `No block "${p.block}"` });
        continue;
      }
      if (!fitsSlot(b, s))
        issues.push({
          code: "wrong-slot",
          pick: p.id,
          entry,
          message: `${b.name} does not belong in ${s.name}`,
        });
      if (!s.appliesTo.some((t) => typeIsA(e.type, t)))
        issues.push({
          code: "wrong-type",
          pick: p.id,
          entry,
          message: `${s.name} is for ${s.appliesTo.join(", ")}, but ${e.title} is not one`,
        });
      const r = range(p, entry);
      ok.push({ p, b, s, r: { start: fin(r.start), end: fin(r.end) } });
      if (p.level && !(s.levels ?? []).includes(p.level))
        issues.push({
          code: "unknown-level",
          pick: p.id,
          entry,
          message: `${s.name} has no level "${p.level}"`,
        });
      const life = e.time;
      if (
        life &&
        p.valid &&
        ((p.valid.start !== null && life.end !== null && p.valid.start >= life.end) ||
          (p.valid.end !== null && life.start !== null && p.valid.end <= life.start))
      )
        issues.push({
          code: "outside-life",
          pick: p.id,
          entry,
          message: `${b.name} is dated outside the life of ${e.title}`,
        });
      if (b.rule && rule) {
        const broken = rule(entry, b.rule, { start: fin(r.start), end: fin(r.end) });
        if (broken) issues.push({ code: "rule-broken", pick: p.id, entry, message: `${b.name}: ${broken}` });
      }
      if (b.requires?.coversPlaceType?.length && covers) {
        if (covers(entry, b.requires.coversPlaceType, { start: fin(r.start), end: fin(r.end) }) === false)
          issues.push({
            code: "requirement-unmet",
            pick: p.id,
            entry,
            message: `${b.name} needs: ${b.requires.text.charAt(0).toLowerCase()}${b.requires.text.slice(1)}`,
          });
      }
    }
    // Banks that open with a nature or calling, and blocks that need another block, at the same time.
    const usedSlots = new Set(ok.map((x) => x.s.id));
    const defaults = new Set(
      data.slots.filter((s) => s.default && !usedSlots.has(s.id)).map((s) => s.default as string),
    );
    const heldDuring = (ids: readonly string[], r: TimeRange) =>
      ids.some((id) => defaults.has(id)) || ok.some((x) => ids.includes(x.b.id) && overlap(x.r, r));
    const blockName = (id: string) => blocks.get(id)?.name ?? id;
    for (const x of ok) {
      // A bank for another type of entry is reported once, as wrong-type.
      if (x.s.when?.length && x.s.appliesTo.some((t) => typeIsA(e.type, t)) && !heldDuring(x.s.when, x.r))
        issues.push({
          code: "closed-slot",
          pick: x.p.id,
          entry,
          message: `${x.s.name} is for ${x.s.when.map(blockName).join(" or ")}, which ${e.title} is not when ${x.b.name} is picked`,
        });
      const needs = x.b.requires?.blocks;
      if (needs?.length && !heldDuring(needs, x.r))
        issues.push({
          code: "requirement-unmet",
          pick: x.p.id,
          entry,
          message: `${x.b.name} needs: ${x.b.requires!.text.charAt(0).toLowerCase()}${x.b.requires!.text.slice(1)}`,
        });
    }
    // One-choice slots with two picks at once; soft limits.
    const bySlot = new Map<string, typeof ok>();
    for (const x of ok) bySlot.set(x.s.id, [...(bySlot.get(x.s.id) ?? []), x]);
    for (const [, list] of bySlot) {
      const s = list[0]!.s;
      const moments = [...new Set(list.map((x) => x.r.start ?? Number.MIN_SAFE_INTEGER))].sort(
        (a, b) => a - b,
      );
      for (const t of moments) {
        const live = list.filter((x) => isValidAt(x.r, t));
        if (s.mode === "one" && live.length > 1) {
          issues.push({
            code: "two-in-one",
            pick: live[1]!.p.id,
            entry,
            ...(t !== Number.MIN_SAFE_INTEGER ? { at: t } : {}),
            message: `${e.title} has ${live.map((x) => x.b.name).join(" and ")} as ${s.name} at once; it takes one`,
          });
          break;
        }
        if (s.mode === "many" && s.softLimit && live.length > s.softLimit) {
          issues.push({
            code: "over-limit",
            pick: live[live.length - 1]!.p.id,
            entry,
            ...(t !== Number.MIN_SAFE_INTEGER ? { at: t } : {}),
            message: `${e.title} has ${live.length} ${s.name.toLowerCase()}; ${s.softLimit} is the usual most`,
          });
          break;
        }
      }
    }
    // Incompatible blocks at the same time, in any slot; opposites within one slot (a faith can
    // count Brave among its virtues and Craven among its sins).
    for (let i = 0; i < ok.length; i++)
      for (let j = i + 1; j < ok.length; j++) {
        const a = ok[i]!;
        const b = ok[j]!;
        const incompatible = a.b.incompatible.includes(b.b.id) || b.b.incompatible.includes(a.b.id);
        const opposite = a.b.opposite === b.b.id || b.b.opposite === a.b.id;
        const clash = incompatible || (opposite && a.s.id === b.s.id);
        if (clash && overlap(a.r, b.r))
          issues.push({
            code: "incompatible",
            pick: b.p.id,
            entry,
            message: `${e.title}: ${a.b.name} and ${b.b.name} do not go together`,
          });
      }
  }
  return issues;
}

/** For each slot two entries share, what each one has at t: the compare view. */
export function compareSlots(
  slots: readonly Slot[],
  picksA: readonly Pick[],
  picksB: readonly Pick[],
  t: number | null,
): { slot: Slot; a: string[]; b: string[]; same: boolean }[] {
  const at = (ps: readonly Pick[], s: Slot) =>
    ps
      .filter((p) => p.slot === s.id && (t === null || isValidAt(p.valid, t)))
      .map((p) => p.block)
      .sort();
  return [...slots]
    .sort((x, y) => x.sort - y.sort)
    .map((s) => {
      const a = at(picksA, s);
      const b = at(picksB, s);
      return { slot: s, a, b, same: a.join() === b.join() };
    })
    .filter((row) => row.a.length || row.b.length);
}
