/**
 * Landholdings: a group (a guild, a family, an order, a faith) or a person holds land inside a
 * polity without being the polity. Each holding is a coverage on the Holdings layer: its
 * strength is the tenure (owned outright, leased, granted, free use...) and its terms are the
 * rights and duties that come with it. Two holdings of the same group can have different terms:
 * a guild's hall owned outright, its market stalls leased by the year.
 */

export interface Tenure {
  /** The word stored as the coverage's strength. */
  id: string;
  meaning: string;
}

/** How land is held. Ordered from the fullest hold to the weakest. */
export const HOLDING_TENURES: readonly Tenure[] = [
  {
    id: "free use",
    meaning:
      "Inside the polity, but the holder governs it alone: no royal officials, courts or taxes (a pilgrimage site run by its faith, an embassy).",
  },
  { id: "owned outright", meaning: "Owned with no lord above it, to sell or bequeath (allodial land)." },
  { id: "endowment", meaning: "Given forever to a faith or charity; it can never be sold (mortmain)." },
  { id: "fief", meaning: "Held of a lord in return for service or loyalty." },
  {
    id: "charter",
    meaning: "Rights over the land granted by charter: a guild quarter, a free town's market.",
  },
  { id: "grant", meaning: "Given by the ruler, who may take it back." },
  { id: "concession", meaning: "The right to work it: a mine, a forest, a trading post." },
  { id: "lease", meaning: "Rented for a term or for a yearly rent." },
  { id: "pledge", meaning: "Held as security for a debt until it is repaid." },
  { id: "stewardship", meaning: "Run on behalf of its owner: a regent, a trustee, an abbey's bailiff." },
  { id: "shared use", meaning: "Used in common with others: grazing, fishing, a shared quay." },
  { id: "occupied", meaning: "Held without any title, by force or custom." },
];

export interface HoldingTerm {
  id: string;
  name: string;
  meaning: string;
  family: (typeof TERM_FAMILIES)[number];
}

export const TERM_FAMILIES = ["Rule", "Money", "Arms", "Use", "Limits", "Faith"] as const;

const term = (family: HoldingTerm["family"], id: string, name: string, meaning = ""): HoldingTerm => ({
  id,
  name,
  meaning,
  family,
});

/** The rights and duties a holding can carry, picked per holding. */
export const HOLDING_TERMS: readonly HoldingTerm[] = [
  term("Rule", "own-law", "Its own laws", "The holder's rules apply inside, not the polity's."),
  term("Rule", "low-justice", "Low justice", "Judges petty crimes and disputes."),
  term("Rule", "high-justice", "High justice", "Judges every crime, up to death."),
  term("Rule", "immunity", "No officials enter", "The polity's officers may not come in without leave."),
  term("Rule", "sanctuary", "Sanctuary", "Those who flee inside cannot be seized."),
  term("Rule", "appoints-officers", "Appoints its own officers"),
  term("Money", "tax-exempt", "Free of taxes"),
  term("Money", "collects-taxes", "Collects taxes"),
  term("Money", "collects-tolls", "Collects tolls"),
  term("Money", "keeps-revenue", "Keeps all revenue"),
  term("Money", "pays-rent", "Pays rent"),
  term("Money", "pays-tribute", "Pays tribute to the polity"),
  term("Money", "mints-coin", "Mints coin"),
  term("Money", "market-right", "Holds markets and fairs"),
  term("Arms", "may-fortify", "May fortify"),
  term("Arms", "own-garrison", "Keeps its own garrison"),
  term("Arms", "owes-troops", "Owes troops", "Must send soldiers when the polity calls."),
  term("Arms", "no-quartering", "No troops quartered", "The polity's soldiers may not lodge there."),
  term("Use", "may-sell", "May sell it"),
  term("Use", "may-bequeath", "May bequeath it"),
  term("Use", "may-sublet", "May sublet it"),
  term("Use", "may-build", "May build"),
  term("Use", "may-mine", "May mine or quarry"),
  term("Use", "may-farm", "May farm or graze"),
  term("Use", "may-hunt", "May hunt and fish"),
  term("Limits", "revocable", "Revocable at will", "The polity can take it back at any time."),
  term("Limits", "for-life", "For the holder's life", "Returns when the holder dies."),
  term("Limits", "reverts", "Reverts to the crown", "Returns if the line or the group ends."),
  term("Limits", "inspected", "Inspected by the polity"),
  term("Limits", "public-access", "Open to the public", "Anyone may pass or visit."),
  term("Faith", "own-worship", "Free worship", "Its own rites, whatever the polity's faith."),
  term("Faith", "pilgrim-access", "Pilgrims admitted"),
  term("Faith", "burial-right", "Right of burial"),
  term("Faith", "consecrated", "Consecrated ground"),
];

/** Terms that make no sense with a tenure: a lease cannot be sold, an endowment never. */
export const TENURE_CONFLICTS: Record<string, readonly string[]> = {
  lease: ["may-sell", "may-bequeath"],
  endowment: ["may-sell"],
  pledge: ["may-sell", "may-bequeath"],
  stewardship: ["may-sell", "may-bequeath"],
  grant: ["may-sell"],
  occupied: ["may-sell", "may-bequeath"],
  "owned outright": ["revocable"],
  "free use": ["inspected"],
};

/** A holding's terms that its tenure rules out. */
export function termConflicts(tenure: string, terms: readonly string[]): string[] {
  const bad = TENURE_CONFLICTS[tenure] ?? [];
  return terms.filter((t) => bad.includes(t));
}

export const termName = (id: string): string => HOLDING_TERMS.find((t) => t.id === id)?.name ?? id;
