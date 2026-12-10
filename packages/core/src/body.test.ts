import { describe, expect, it } from "vitest";
import { bodyFromMarkup, bodyFromText, extractMentions, extractText } from "./index.js";

describe("page bodies", () => {
  const titles: Record<string, string> = { "julius-caesar": "Julius Caesar", augustus: "Augustus" };
  const body = bodyFromMarkup(
    "Founded when [[augustus]] took power after [[julius-caesar|Caesar]] died.\n\nIt lasted five centuries. [[augustus]] again.",
    (id) => titles[id],
  );

  it("turns [[links]] into mention nodes with labels", () => {
    expect(extractMentions(body)).toEqual(["augustus", "julius-caesar"]);
    expect(JSON.stringify(body)).toContain('"label":"Caesar"');
    expect(JSON.stringify(body)).toContain('"label":"Augustus"');
  });

  it("extracts plain text for search, one line per paragraph", () => {
    expect(extractText(body)).toBe(
      "Founded when Augustus took power after Caesar died.\nIt lasted five centuries. Augustus again.",
    );
  });

  it("handles empty or odd bodies", () => {
    expect(extractMentions(null)).toEqual([]);
    expect(extractText(undefined)).toBe("");
    expect(extractText(bodyFromText("One\n\nTwo"))).toBe("One\nTwo");
  });
});
