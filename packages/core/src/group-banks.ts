/**
 * The group banks: a group's kind (exactly one, dated: Family, Order, Guild or company...), its
 * purposes (several, dated: Trade, War, Worship...) and the banks they open, the way a person
 * has a nature and callings and a place a form and functions. Ten families of banks describe
 * every group alike (size, standing, structure, membership, wealth...); each kind and purpose
 * opens a few of its own (an Order's vows, a Family's succession, a guild's privileges).
 *
 * Religions, religion families and faiths stay types of their own, of the Faith kind: their
 * faith tree, tenets and doctrines are built on those types.
 */
import type { Block, Preset, Slot } from "./blocks.js";
import type { FieldDef } from "./defaults.js";
import { group, names, slot } from "./banks-kit.js";

const G = ["group"];

export const GROUP_KINDS = {
  family: "kind-family",
  faith: "kind-faith",
  culture: "kind-culture",
  social: "kind-social-class",
  order: "kind-order",
  guild: "kind-guild",
  institution: "kind-institution",
  faction: "kind-faction",
  military: "kind-military",
  secret: "kind-secret-society",
  band: "kind-band",
} as const;

export const PURPOSES = {
  rule: "purpose-rule",
  worship: "purpose-worship",
  learning: "purpose-learning",
  magic: "purpose-magic",
  trade: "purpose-trade",
  craft: "purpose-craft",
  war: "purpose-war",
  law: "purpose-law",
  care: "purpose-care",
  crime: "purpose-crime",
  exploration: "purpose-exploration",
  art: "purpose-art",
  kinship: "purpose-kinship",
} as const;

const K = GROUP_KINDS;
const U = PURPOSES;

/** The kind each religion type has: a religion, a religion family and a faith are Faiths. */
export const GROUP_TYPE_KINDS: Record<string, string> = {
  religion: K.faith,
};

/** Kinds whose members hold ranks in order, and the ladder each starts with. */
export const DEFAULT_RANKS: Record<string, readonly string[]> = {
  [K.order]: ["Novice", "Brother or sister", "Knight or adept", "Commander", "Grand master"],
  [K.guild]: ["Apprentice", "Journeyman", "Master", "Warden", "Guildmaster"],
  [K.institution]: ["Clerk", "Member", "Officer", "Councillor", "Head"],
  [K.military]: ["Recruit", "Soldier", "Sergeant", "Captain", "General"],
  [K.secret]: ["Initiate", "Adept", "Inner circle", "Master"],
  [K.family]: ["Member", "Cadet", "Heir", "Head of the family"],
  [K.faction]: ["Supporter", "Member", "Leader"],
  [K.band]: ["Member", "Leader"],
};

/** Standings of people in groups, offered when adding a member. Any other word is allowed. */
export const GROUP_STANDINGS = [
  "founder",
  "head",
  "officer",
  "full member",
  "novice",
  "honorary",
  "lapsed",
  "expelled",
  "martyr",
];

export const GROUP_SLOTS: readonly Slot[] = [
  // Kind and purposes
  slot(600, "group-kind", "Kind", G, "Kind and purposes", "one"),
  slot(601, "group-purpose", "Purposes", G, "Kind and purposes", "many"),
  // A. Size and reach
  slot(610, "group-size", "Size", G, "Size and reach", "one"),
  slot(611, "group-reach", "Reach", G, "Size and reach", "one"),
  // B. Standing
  slot(620, "group-legal-standing", "Legal standing", G, "Standing", "one"),
  slot(621, "group-public-face", "Public face", G, "Standing", "one"),
  slot(622, "group-condition", "Condition", G, "Standing", "one"),
  // C. Structure
  slot(630, "group-leadership", "Leadership", G, "Structure", "one"),
  slot(631, "group-hierarchy", "Hierarchy", G, "Structure", "one"),
  slot(632, "group-decisions", "Decision making", G, "Structure", "one"),
  // D. Membership
  slot(640, "group-entry", "How members join", G, "Membership", "many"),
  slot(641, "group-exit", "How members leave", G, "Membership", "one"),
  slot(642, "group-who-may-join", "Who may join", G, "Membership", "many"),
  slot(643, "group-loyalty", "Loyalty of members", G, "Membership", "one"),
  slot(644, "group-cohesion", "Cohesion", G, "Membership", "one"),
  // E. Wealth
  slot(650, "group-wealth", "Wealth", G, "Wealth", "one"),
  slot(651, "group-income", "Income", G, "Wealth", "many"),
  // F. Secrecy and renown
  slot(660, "group-secrets", "Secrets", G, "Secrecy and renown", "many", {
    authorOnly: true,
    levels: ["Rumoured", "Suspected", "Known to few"],
  }),
  slot(661, "group-reputation", "Reputation", G, "Secrecy and renown", "many", { softLimit: 3 }),
  // G. Kinds
  slot(670, "family-type", "Family type", G, "Kind", "one", { when: [K.family] }),
  slot(671, "family-headship", "Succession of headship", G, "Kind", "one", { when: [K.family] }),
  slot(672, "family-inheritance", "Inheritance of property", G, "Kind", "one", { when: [K.family] }),
  slot(673, "family-marriage", "Marriage policy", G, "Kind", "many", { when: [K.family] }),
  slot(674, "family-trait", "Family traits", G, "Kind", "many", { when: [K.family], softLimit: 3 }),
  slot(675, "family-descent", "Who counts as family", G, "Kind", "one", { when: [K.family] }),
  slot(676, "culture-way-of-life", "Way of life", G, "Kind", "one", { when: [K.culture] }),
  slot(677, "culture-diaspora", "Diaspora", G, "Kind", "one", { when: [K.culture] }),
  slot(678, "class-rank", "Rank in society", G, "Kind", "one", { when: [K.social] }),
  slot(679, "class-rights", "Rights", G, "Kind", "many", { when: [K.social] }),
  slot(680, "class-duties", "Duties", G, "Kind", "many", { when: [K.social] }),
  slot(681, "class-mobility", "Mobility", G, "Kind", "one", { when: [K.social] }),
  slot(682, "order-vows", "Vows", G, "Kind", "many", { when: [K.order] }),
  slot(683, "order-initiation", "Initiation", G, "Kind", "one", { when: [K.order, K.secret] }),
  slot(684, "guild-privileges", "Privileges", G, "Kind", "many", { when: [K.guild] }),
  slot(685, "guild-ownership", "Ownership", G, "Kind", "one", { when: [K.guild] }),
  slot(686, "institution-authority", "Authority over", G, "Kind", "many", { when: [K.institution] }),
  slot(687, "institution-appointment", "Appointment", G, "Kind", "one", { when: [K.institution] }),
  slot(688, "faction-methods", "Methods", G, "Kind", "many", { when: [K.faction] }),
  slot(689, "faction-outcome", "Outcome", G, "Kind", "one", { when: [K.faction] }),
  slot(690, "military-arm", "Arm", G, "Kind", "many", { when: [K.military] }),
  slot(691, "military-recruitment", "Recruitment", G, "Kind", "one", { when: [K.military] }),
  slot(692, "secret-cells", "Cell structure", G, "Kind", "one", { when: [K.secret] }),
  slot(693, "band-bond", "Bond", G, "Kind", "one", { when: [K.band] }),
  // H. Purposes
  slot(700, "purpose-studies", "Fields of study", G, "Purpose", "many", { when: [U.learning] }),
  slot(701, "purpose-magic-arts", "Magic practised", G, "Purpose", "many", { when: [U.magic] }),
  slot(702, "purpose-trade-goods", "Goods traded", G, "Purpose", "many", {
    when: [U.trade],
    from: ["trade-good"],
  }),
  slot(703, "purpose-crafts", "Crafts", G, "Purpose", "many", { when: [U.craft] }),
  slot(704, "purpose-war-style", "Way of war", G, "Purpose", "many", { when: [U.war] }),
  slot(705, "purpose-care", "Who they care for", G, "Purpose", "many", { when: [U.care] }),
  slot(706, "purpose-crime", "Rackets", G, "Purpose", "many", { when: [U.crime] }),
  slot(707, "purpose-arts", "Arts", G, "Purpose", "many", { when: [U.art] }),
];

export const GROUP_BLOCKS: readonly Block[] = [
  ...group("group-kind", [
    [K.family, "Family", "Belong by birth, marriage or adoption: a dynasty, a clan, a bloodline."],
    [K.faith, "Faith", "Belong by belief and rite: a religion, a branch, a sect."],
    [K.culture, "Culture", "Belong by language, custom and upbringing: a people, a diaspora."],
    [K.social, "Social class", "Belong by birth or wealth, set by law or custom: an estate, a caste."],
    [K.order, "Order", "Belong by vow or initiation, for life: monastic, knightly, magical orders."],
    [K.guild, "Guild or company", "Belong by contract or apprenticeship: guilds, companies, banks."],
    [K.institution, "Institution", "Belong by appointment: a university, a court, a parliament."],
    [K.faction, "Faction", "Belong by a shared goal, often for a time: a party, a revolt."],
    [K.military, "Military force", "Belong by enlistment, levy or pay: an army, a company, a fleet."],
    [K.secret, "Secret society", "Belong by hidden initiation: a cult, a spy ring, a thieves' guild."],
    [K.band, "Band", "Belong by choice, small and informal: a party, a crew, a gang."],
  ]),
  ...group("group-purpose", [
    [U.rule, "Rule", "Holds authority over its members, land or a realm."],
    [U.worship, "Worship", "Keeps rites, serves a god or a faith."],
    [U.learning, "Learning", "Studies, teaches, keeps knowledge."],
    [U.magic, "Magic", "Practises or guards magic."],
    [U.trade, "Trade", "Buys, sells, lends."],
    [U.craft, "Craft", "Makes things and sets their standards."],
    [U.war, "War", "Fights, guards, conquers."],
    [U.law, "Law", "Judges, enforces, punishes."],
    [U.care, "Care", "Tends the sick, the poor, travellers."],
    [U.crime, "Crime", "Lives outside the law."],
    [U.exploration, "Exploration", "Seeks new lands, routes and knowledge."],
    [U.art, "Art", "Makes or sponsors art."],
    [U.kinship, "Kinship", "Keeps ties of blood on purpose."],
  ]),
  ...group(
    "group-size",
    names("gsize", [
      ["Handful", "Fewer than 10."],
      ["Small", "10 to 100."],
      ["Company", "100 to 1,000."],
      ["Host", "1,000 to 100,000."],
      ["Multitude", "More than 100,000."],
    ]),
  ),
  ...group(
    "group-reach",
    names("greach", [
      ["Local", "One town or valley."],
      ["Regional", "A province or region."],
      ["Realm-wide", "A whole realm."],
      ["International", "Several realms."],
      ["World-spanning", "Most of the known world."],
      ["Planar", "Beyond this world."],
    ]),
  ),
  ...group(
    "group-legal-standing",
    names("glegal", [
      ["Chartered", "Granted rights by a ruler or a faith."],
      ["Recognised", "Lawful and known."],
      ["Tolerated", "Not lawful, not punished."],
      ["Unrecognised", "Has no standing in law."],
      ["Banned", "Forbidden; members punished if caught."],
      ["Hunted", "Actively destroyed by the powers that be."],
    ]),
  ),
  ...group(
    "group-public-face",
    names("gface", [
      ["Open", "Everyone knows of it."],
      ["Discreet", "Known, but keeps to itself."],
      ["Rumoured", "Talked of, never proved."],
      ["Hidden", "Its existence is secret."],
      ["Forgotten", "Once known, now forgotten."],
    ]),
  ),
  ...group(
    "group-condition",
    names("gcond", [
      ["Founding", "Just formed."],
      ["Rising", "Growing in numbers and power."],
      ["Flourishing", "At its height."],
      ["Declining", "Losing members or power."],
      ["Dormant", "Still exists, does nothing."],
      ["Defunct", "Gone, though remembered."],
      ["Revived", "Brought back after an end."],
    ]),
  ),
  ...group(
    "group-leadership",
    names("glead", [
      ["Single head", "One leader."],
      ["Council", "A small council leads."],
      ["Assembly", "All members decide together."],
      ["Rotating", "Leadership passes in turn."],
      ["Hereditary", "Passes by birth."],
      ["Leaderless", "No one leads."],
    ]),
  ),
  ...group(
    "group-hierarchy",
    names("ghier", [
      ["Flat", "All members are equal."],
      ["Ranked", "A ladder of ranks."],
      ["Cellular", "Small cells that do not know each other."],
      ["Federated", "Chapters or branches under a head."],
      ["Patron and clients", "Members bound to a patron."],
    ]),
  ),
  ...group(
    "group-decisions",
    names("gdecide", [
      ["By decree", "The head decides."],
      ["By vote", "Members vote."],
      ["By consensus", "All must agree."],
      ["By lot", "Chance decides."],
      ["By divination", "Signs and oracles decide."],
      ["By seniority", "The eldest decide."],
    ]),
  ),
  ...group(
    "group-entry",
    names("gjoin", [
      ["Birth", ""],
      ["Marriage", ""],
      ["Adoption", ""],
      ["Vow", ""],
      ["Initiation", ""],
      ["Apprenticeship", ""],
      ["Purchase", "Membership is bought."],
      ["Election", "Members choose new members."],
      ["Conscription", "Taken by force or law."],
      ["Conquest", "Joined by the defeated."],
    ]),
  ),
  ...group(
    "group-exit",
    names("gleave", [
      ["Free to leave", ""],
      ["Released by superiors", ""],
      ["Only by death", "Once a member, always a member."],
      ["Expulsion only", "Members cannot leave, only be cast out."],
    ]),
  ),
  ...group(
    "group-who-may-join",
    names("gwho", [
      ["Anyone", ""],
      ["One sex", ""],
      ["Nobles only", ""],
      ["Commoners only", ""],
      ["One faith", ""],
      ["One culture", ""],
      ["One species", ""],
      ["Mages only", ""],
      ["The gifted", "Those with a rare trait or power."],
    ]),
  ),
  ...group(
    "group-loyalty",
    names("gloyal", [
      ["Fanatical", ""],
      ["Devoted", ""],
      ["Dutiful", ""],
      ["Mercenary", "Loyal while paid."],
      ["Wavering", ""],
    ]),
  ),
  ...group(
    "group-cohesion",
    names("gcohere", [
      ["United", ""],
      ["Strained", ""],
      ["Factious", "Split into camps."],
      ["Splintering", "About to break apart."],
    ]),
  ),
  ...group(
    "group-wealth",
    names("gwealth", [
      ["Destitute", ""],
      ["Poor", ""],
      ["Comfortable", ""],
      ["Rich", ""],
      ["Fabulously rich", ""],
    ]),
  ),
  ...group(
    "group-income",
    names("gincome", [
      ["Dues", "Paid by members."],
      ["Tithes", "Paid by the faithful."],
      ["Trade", ""],
      ["Rents", "From land and buildings it holds."],
      ["Plunder", ""],
      ["Patronage", "Gifts from the powerful."],
      ["Fees", "Paid for its services."],
      ["Grants from rulers", ""],
      ["Crime", ""],
    ]),
  ),
  ...group(
    "group-secrets",
    names("gsecret", [
      ["Hidden membership", "Who belongs is secret."],
      ["Hidden goals", "What it really wants is secret."],
      ["Hidden rites", "What it does behind closed doors is secret."],
      ["Hidden leader", "Who leads it is secret."],
      ["Hidden wealth", "What it owns is secret."],
    ]),
  ),
  ...group(
    "group-reputation",
    names("grep", [
      ["Respected", ""],
      ["Feared", ""],
      ["Admired", ""],
      ["Despised", ""],
      ["Mocked", ""],
      ["Mysterious", ""],
    ]),
  ),
  // Family
  ...group(
    "family-type",
    names("family", [
      ["Royal dynasty", ""],
      ["Noble house", ""],
      ["Gentry", ""],
      ["Merchant family", ""],
      ["Peasant clan", ""],
      ["Tribal lineage", ""],
      ["Bloodline", "A supernatural line: vampires, the fey-touched."],
    ]),
  ),
  ...group(
    "family-headship",
    names("headship", [
      ["Eldest son", ""],
      ["Eldest child", ""],
      ["Elected by elders", ""],
      ["Strongest", ""],
      ["Chosen by the head", ""],
      ["Mother to daughter", ""],
    ]),
  ),
  ...group(
    "family-inheritance",
    names("inherit", [
      ["Primogeniture", "All to the heir."],
      ["Equal shares", ""],
      ["Entail", "Bound to the family forever."],
      ["Communal", "Held by the family as a whole."],
      ["To the youngest", ""],
    ]),
  ),
  ...group(
    "family-marriage",
    names("fmarry", [
      ["Marry within", ""],
      ["Marry up", ""],
      ["Alliance marriages", ""],
      ["Cousin marriage", ""],
      ["Never with outsiders", ""],
    ]),
  ),
  ...group(
    "family-trait",
    names("ftrait", [
      ["Ambitious", ""],
      ["Pious", ""],
      ["Martial", ""],
      ["Scholarly", ""],
      ["Cursed", ""],
      ["Long-lived", ""],
      ["Mad streak", ""],
    ]),
  ),
  ...group(
    "family-descent",
    names("descent", [
      ["Through fathers", "Patrilineal."],
      ["Through mothers", "Matrilineal."],
      ["Through both", ""],
    ]),
  ),
  // Culture
  ...group(
    "culture-way-of-life",
    names("life", [
      ["Nomadic", ""],
      ["Pastoral", ""],
      ["Farming", ""],
      ["Urban", ""],
      ["Seafaring", ""],
      ["Forest-dwelling", ""],
      ["Underground", ""],
    ]),
  ),
  ...group(
    "culture-diaspora",
    names("diaspora", [
      ["None", ""],
      ["Small", ""],
      ["Large", ""],
      ["Larger than the homeland", ""],
    ]),
  ),
  // Social class
  ...group(
    "class-rank",
    names("crank", [
      ["Ruling", ""],
      ["Privileged", ""],
      ["Free", ""],
      ["Dependent", ""],
      ["Unfree", ""],
      ["Outcast", ""],
    ]),
  ),
  ...group(
    "class-rights",
    names("cright", [
      ["Bear arms", ""],
      ["Own land", ""],
      ["Hold office", ""],
      ["Vote", ""],
      ["Exempt from taxes", ""],
      ["Tried by peers", ""],
    ]),
  ),
  ...group(
    "class-duties",
    names("cduty", [
      ["Military service", ""],
      ["Labour service", ""],
      ["Tithes", ""],
      ["Taxes", ""],
      ["Prayer", ""],
    ]),
  ),
  ...group(
    "class-mobility",
    names("cmove", [
      ["Closed caste", ""],
      ["Rare promotion", ""],
      ["Bought entry", ""],
      ["Open", ""],
    ]),
  ),
  // Order
  ...group(
    "order-vows",
    names("ovow", [
      ["Poverty", ""],
      ["Chastity", ""],
      ["Obedience", ""],
      ["Silence", ""],
      ["Pacifism", ""],
      ["Secrecy", ""],
      ["Service unto death", ""],
    ]),
  ),
  ...group(
    "order-initiation",
    names("initiate", [
      ["Novitiate", "Years of probation."],
      ["Trial", ""],
      ["Ordeal", ""],
      ["Ritual", ""],
      ["Sponsorship", "A member vouches for the newcomer."],
    ]),
  ),
  // Guild or company
  ...group(
    "guild-privileges",
    names("privilege", [
      ["Monopoly", ""],
      ["Price setting", ""],
      ["Quality marks", ""],
      ["Own courts", ""],
      ["Tax farming", ""],
      ["Charter to trade abroad", ""],
    ]),
  ),
  ...group(
    "guild-ownership",
    names("gown", [
      ["Members' guild", ""],
      ["Family firm", ""],
      ["Joint-stock", ""],
      ["Crown company", ""],
      ["Temple company", ""],
    ]),
  ),
  // Institution
  ...group(
    "institution-authority",
    names("over", [
      ["Its members", ""],
      ["A polity", ""],
      ["A faith", ""],
      ["A field of knowledge", ""],
      ["A region", ""],
    ]),
  ),
  ...group(
    "institution-appointment",
    names("appoint", [
      ["By the ruler", ""],
      ["By election", ""],
      ["By examination", ""],
      ["Bought", ""],
      ["Hereditary", ""],
    ]),
  ),
  // Faction
  ...group(
    "faction-methods",
    names("method", [
      ["Petitions", ""],
      ["Bribery", ""],
      ["Assassination", ""],
      ["Open revolt", ""],
      ["Propaganda", ""],
      ["Secession", ""],
    ]),
  ),
  ...group(
    "faction-outcome",
    names("outcome", [
      ["Won", ""],
      ["Lost", ""],
      ["Compromise", ""],
      ["Absorbed", ""],
      ["Ongoing", ""],
    ]),
  ),
  // Military force
  ...group(
    "military-arm",
    names("arm", [
      ["Infantry", ""],
      ["Cavalry", ""],
      ["Archers", ""],
      ["Siege", ""],
      ["Navy", ""],
      ["Air", ""],
      ["Monsters", ""],
    ]),
  ),
  ...group(
    "military-recruitment",
    names("recruit", [
      ["Levy", ""],
      ["Professional", ""],
      ["Mercenary", ""],
      ["Slave soldiers", ""],
      ["Feudal host", ""],
      ["Volunteers", ""],
    ]),
  ),
  // Secret society and band
  ...group(
    "secret-cells",
    names("cells", [
      ["Small cells", "Cells of three to five."],
      ["Circles", "Inner and outer circles."],
      ["Single hidden master", ""],
    ]),
  ),
  ...group(
    "band-bond",
    names("bond", [
      ["Friendship", ""],
      ["Contract", ""],
      ["Oath", ""],
      ["Debt", ""],
      ["Shared enemy", ""],
    ]),
  ),
  // Purposes
  ...group(
    "purpose-studies",
    names("study", [
      ["Theology", ""],
      ["Law", ""],
      ["Medicine", ""],
      ["Natural philosophy", ""],
      ["History", ""],
      ["Languages", ""],
      ["Astronomy", ""],
      ["Engineering", ""],
    ]),
  ),
  ...group(
    "purpose-magic-arts",
    names("art-magic", [
      ["Healing", ""],
      ["Divination", ""],
      ["Elements", ""],
      ["Necromancy", ""],
      ["Enchantment", ""],
      ["Summoning", ""],
      ["Forbidden arts", ""],
    ]),
  ),
  ...group(
    "purpose-crafts",
    names("craft", [
      ["Masonry", ""],
      ["Weaving", ""],
      ["Smithing", ""],
      ["Goldsmithing", ""],
      ["Shipbuilding", ""],
      ["Brewing", ""],
      ["Printing", ""],
    ]),
  ),
  ...group(
    "purpose-war-style",
    names("warstyle", [
      ["Holy war", ""],
      ["Defence", ""],
      ["Raiding", ""],
      ["Garrison duty", ""],
      ["Escort", ""],
    ]),
  ),
  ...group(
    "purpose-care",
    names("care", [
      ["The sick", ""],
      ["The poor", ""],
      ["Pilgrims and travellers", ""],
      ["Orphans", ""],
      ["The dying", ""],
    ]),
  ),
  ...group(
    "purpose-crime",
    names("racket", [
      ["Smuggling", ""],
      ["Theft", ""],
      ["Extortion", ""],
      ["Forgery", ""],
      ["Murder for hire", ""],
      ["Gambling", ""],
    ]),
  ),
  ...group(
    "purpose-arts",
    names("arts", [
      ["Painting", ""],
      ["Music", ""],
      ["Theatre", ""],
      ["Poetry", ""],
      ["Architecture", ""],
    ]),
  ),
];

export const GROUP_PRESETS: readonly Preset[] = [
  {
    id: "royal-dynasty",
    name: "Royal dynasty",
    meaning: "A ruling house that marries for alliances.",
    appliesTo: "group",
    blocks: [
      K.family,
      U.rule,
      U.kinship,
      "family-royal-dynasty",
      "headship-eldest-son",
      "fmarry-alliance-marriages",
      "greach-realm-wide",
    ],
  },
  {
    id: "knightly-order",
    name: "Knightly order",
    meaning: "Warrior monks under vows, with chapters across realms.",
    appliesTo: "group",
    blocks: [
      K.order,
      U.war,
      U.worship,
      "ovow-poverty",
      "ovow-chastity",
      "ovow-obedience",
      "ghier-federated",
      "greach-international",
    ],
  },
  {
    id: "monastic-order",
    name: "Monastic order",
    meaning: "Monks or nuns living by a rule, praying, teaching and caring.",
    appliesTo: "group",
    blocks: [
      K.order,
      U.worship,
      U.learning,
      U.care,
      "ovow-poverty",
      "ovow-obedience",
      "initiate-novitiate",
      "glegal-chartered",
    ],
  },
  {
    id: "merchant-guild",
    name: "Merchant guild",
    meaning: "Traders who hold a monopoly and set prices.",
    appliesTo: "group",
    blocks: [
      K.guild,
      U.trade,
      "privilege-monopoly",
      "privilege-price-setting",
      "gown-members-guild",
      "greach-regional",
    ],
  },
  {
    id: "craft-guild",
    name: "Craft guild",
    meaning: "Masters, journeymen and apprentices of one craft in one town.",
    appliesTo: "group",
    blocks: [
      K.guild,
      U.craft,
      "privilege-quality-marks",
      "gjoin-apprenticeship",
      "ghier-ranked",
      "greach-local",
    ],
  },
  {
    id: "mage-college",
    name: "Mage college",
    meaning: "A recognised school of magic with ranks and trials.",
    appliesTo: "group",
    blocks: [K.order, U.magic, U.learning, "initiate-trial", "ghier-ranked", "glegal-recognised"],
  },
  {
    id: "thieves-guild",
    name: "Thieves' guild",
    meaning: "A hidden network of thieves paying dues to an unseen master.",
    appliesTo: "group",
    blocks: [
      K.secret,
      U.crime,
      "cells-small-cells",
      "gsecret-hidden-leader",
      "glegal-banned",
      "gincome-dues",
      "racket-theft",
    ],
  },
  {
    id: "mercenary-company",
    name: "Mercenary company",
    meaning: "Soldiers who fight for whoever pays.",
    appliesTo: "group",
    blocks: [K.military, U.war, "recruit-mercenary", "gloyal-mercenary", "gsize-company"],
  },
  {
    id: "university",
    name: "University",
    meaning: "A chartered body of masters and students.",
    appliesTo: "group",
    blocks: [
      K.institution,
      U.learning,
      "appoint-by-examination",
      "glegal-chartered",
      "study-theology",
      "study-law",
      "study-medicine",
    ],
  },
  {
    id: "court-party",
    name: "Court party",
    meaning: "Courtiers pushing one policy or one claimant.",
    appliesTo: "group",
    blocks: [K.faction, U.rule, "method-bribery", "method-propaganda", "outcome-ongoing"],
  },
  {
    id: "adventuring-party",
    name: "Adventuring party",
    meaning: "A handful of friends seeking fortune.",
    appliesTo: "group",
    blocks: [K.band, U.exploration, "bond-friendship", "gsize-handful"],
  },
];

const f = (
  key: string,
  label: string,
  kind: FieldDef["kind"],
  when: string[],
  sort: number,
  timeVarying = false,
): FieldDef => ({ type: "group", key, label, kind, timeVarying, sort, when });

/** The fields of a group's kind and purposes, and what every group has. */
export const GROUP_FIELDS: readonly FieldDef[] = [
  f("head_title", "Title of the head", "entry", [], 3, true),
  f("motto", "Motto", "text", [], 4, true),
  f("colours", "Colours and emblem", "text", [], 5, true),
  f("patron", "Patron saint or deity", "entry", [K.order, K.guild], 6),
  f("group_language", "Language", "entry", [K.culture, K.order, K.institution], 7),
  f("charter", "Rule or charter", "entry", [K.order, K.guild, K.institution], 8),
  // A faction's fields, as before
  f("within", "Within", "entry", [K.faction], 10),
  {
    ...f("goal", "Goal", "choice", [K.faction], 11, true),
    options: [
      "Independence",
      "A claimant on the throne",
      "More rights",
      "A new faith",
      "Change a law",
      "Other",
    ],
  },
  f("leader", "Leader", "entry", [K.faction], 12, true),
  f("target", "Target", "entry", [K.faction], 13),
  f("result", "Result", "entry", [K.faction], 14),
  f("loyal_to", "Loyal to", "entry", [K.military], 15, true),
  f("front", "Front", "entry", [K.secret], 16, true),
  f("base", "Base", "entry", [K.band], 17, true),
  f("quest", "Quest", "text", [K.band], 18, true),
  f("recognition", "Recognition signs", "text", [K.secret], 19),
  f("habit", "Habit or regalia", "text", [K.order], 20),
];
