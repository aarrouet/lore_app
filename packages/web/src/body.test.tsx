import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { bodyFromMarkup } from "@lore/core";
import { Body } from "./body.js";

const html = (body: unknown, links: Record<string, { name: string; exists: boolean }>) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <Body body={body} links={links} href={(id) => `/w/earth/e/${id}`} />
    </MemoryRouter>,
  );

describe("body rendering", () => {
  it("links mentions to their entry, named as at the time cursor", () => {
    const body = bodyFromMarkup("Founded as [[constantinople]] on the Bosporus.", () => "Constantinople");
    const out = html(body, { constantinople: { name: "Byzantium", exists: true } });
    expect(out).toMatch(/<a class="mention" href="\/w\/earth\/e\/constantinople"[^>]*>Byzantium<\/a>/);
    expect(out).toContain("on the Bosporus.");
  });

  it("shows deleted entries as plain text", () => {
    const body = bodyFromMarkup("See [[gone|Old page]].", () => undefined);
    expect(html(body, { gone: { name: "gone", exists: false } })).toContain('class="mention missing"');
  });

  it("keeps marks and refuses unsafe links", () => {
    const body = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "bold", marks: [{ type: "bold" }] },
            { type: "text", text: "bad", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
          ],
        },
      ],
    };
    const out = html(body, {});
    expect(out).toContain("<strong>bold</strong>");
    expect(out).not.toContain("javascript:");
  });
});
