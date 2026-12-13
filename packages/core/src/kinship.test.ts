import { describe, expect, it } from "vitest";
import { FamilyTree } from "./kinship.js";
import type { Gender, Parentage, Partnership } from "./people.js";
import type { TimeRange } from "./time.js";

// Years stand in for seconds.
const people: Record<string, { g: Gender; life: TimeRange }> = {
  gil: { g: "Male", life: { start: 1100, end: 1170 } },
  hana: { g: "Female", life: { start: 1105, end: 1180 } },
  tomas: { g: "Male", life: { start: 1130, end: 1210 } },
  ilsa: { g: "Female", life: { start: 1133, end: 1220 } },
  karl: { g: "Male", life: { start: 1130, end: 1200 } },
  mira: { g: "Female", life: { start: 1160, end: 1240 } },
  pol: { g: "Male", life: { start: 1150, end: 1250 } },
  quin: { g: "Neutral", life: { start: 1190, end: null } },
  aldric: { g: "Male", life: { start: 1180, end: 1250 } },
  bren: { g: "Male", life: { start: 1183, end: 1260 } },
  dax: { g: "Male", life: { start: 1195, end: null } },
  cara: { g: "Female", life: { start: 1170, end: null } },
  eli: { g: "Female", life: { start: 1210, end: null } },
  fen: { g: "Male", life: { start: 1200, end: null } },
};
let n = 0;
const bio = (child: string, parent: string, extra: Partial<Parentage> = {}): Parentage => ({
  id: `p${n++}`,
  child,
  parent,
  kind: "biological",
  legitimacy: [],
  knowledge: "known",
  ...extra,
});
const married = (a: string, b: string, valid?: TimeRange): Partnership => ({
  id: `m${n++}`,
  a,
  b,
  forms: [{ at: null, span: null, value: "married" }],
  recognisedBy: "both",
  knowledge: "known",
  ...(valid ? { valid } : {}),
});

const parentages: Parentage[] = [
  bio("tomas", "gil"),
  bio("tomas", "hana"),
  bio("ilsa", "gil"),
  bio("ilsa", "hana"),
  bio("aldric", "tomas"),
  bio("aldric", "mira"),
  bio("bren", "tomas"),
  bio("bren", "mira"),
  bio("dax", "mira"),
  { id: "u1", child: "dax", unnamed: "dad", kind: "biological", legitimacy: [], knowledge: "known" },
  bio("cara", "ilsa"),
  bio("cara", "karl"),
  bio("eli", "aldric"),
  bio("fen", "cara"),
  bio("quin", "pol"),
  // A secret father: true, but the world believes Karl is Fen's... no: kept simple below.
];
const partnerships: Partnership[] = [
  married("tomas", "mira"),
  married("ilsa", "karl"),
  married("mira", "pol", { start: 1212, end: null }),
];

const tree = (extra: Parentage[] = [], view: "truth" | "public" = "truth") =>
  new FamilyTree(
    {
      parentages: [...parentages, ...extra],
      partnerships,
      unnamed: [{ id: "dad", label: "Unknown father", gender: "Male" }],
      life: (id) => people[id]?.life,
      genderAt: (id) => people[id]?.g,
    },
    view,
  );
const word = (list: { other: string; word: string }[], id: string) => list.find((r) => r.other === id)?.word;

describe("derived relatives", () => {
  it("tells full, half and twin siblings apart", () => {
    const s = tree().siblings("aldric");
    expect(word(s, "bren")).toBe("brother");
    expect(word(s, "dax")).toBe("half-brother (maternal)");
    const twins = tree([bio("zed", "tomas"), bio("zed", "mira")]);
    people.zed = { g: "Male", life: { start: 1183, end: null } };
    expect(word(twins.siblings("bren"), "zed")).toBe("twin brother");
    delete people.zed;
  });

  it("names grandparents, aunts, cousins and removed cousins", () => {
    const k = tree().kin("aldric");
    expect(word(k, "gil")).toBe("grandfather");
    expect(word(k, "ilsa")).toBe("aunt");
    expect(word(k, "cara")).toBe("first cousin");
    expect(word(k, "fen")).toBe("first cousin once removed");
    expect(word(tree().kin("eli"), "gil")).toBe("great-grandfather");
    expect(word(tree().kin("gil"), "eli")).toBe("great-granddaughter");
    expect(word(tree().kin("ilsa"), "aldric")).toBe("nephew");
    const fenGil = tree()
      .kin("fen")
      .find((r) => r.other === "gil");
    expect(fenGil?.via).toEqual(["cara", "ilsa"]);
  });

  it("stops at the default depth", () => {
    // Eli to Fen: up 3 (Aldric, Tomas, Gil), down 3: second cousins.
    expect(word(tree().kin("eli"), "fen")).toBe("second cousin");
    expect(word(tree().kin("eli", 2), "fen")).toBeUndefined();
  });

  it("derives step-relatives that end with the partnership, and in-laws", () => {
    const steps = tree().stepRelatives("aldric");
    const pol = steps.find((r) => r.other === "pol");
    expect(pol?.word).toBe("stepfather");
    expect(pol?.range).toEqual({ start: 1212, end: 1240 });
    expect(word(tree().siblings("aldric"), "quin")).toBe("stepsibling");
    expect(word(tree().inLaws("mira"), "gil")).toBe("father-in-law");
    expect(word(tree().inLaws("karl"), "tomas")).toBe("brother-in-law");
    expect(word(tree().inLaws("tomas"), "karl")).toBe("brother-in-law");
  });

  it("knows orphans, widows and birth order", () => {
    const t = tree();
    expect(t.isOrphanAt("tomas", 1175)).toBe(false);
    expect(t.isOrphanAt("tomas", 1185)).toBe(true);
    expect(t.isWidowedAt("mira", 1211)).toBe(true);
    expect(t.isWidowedAt("mira", 1213)).toBe(false);
    expect(t.birthOrder("aldric")?.text).toBe("eldest son of 3 children");
    expect(t.birthOrder("dax")?.text).toBe("youngest son of 3 children");
  });

  it("follows the truth or what the world believes", () => {
    const secret = bio("fen", "pol", { knowledge: "secret" });
    const believed = bio("fen", "karl", { knowledge: "believed" });
    expect(
      tree([secret, believed])
        .parentsOf("fen")
        .map((p) => p.parent),
    ).toEqual(["cara", "pol"]);
    expect(
      tree([secret, believed], "public")
        .parentsOf("fen")
        .map((p) => p.parent),
    ).toEqual(["cara", "karl"]);
  });
});
