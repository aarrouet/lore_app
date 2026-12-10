/**
 * Helpers for page bodies stored as TipTap / ProseMirror JSON.
 * A link to another entry is a node `{ type: "mention", attrs: { id, label } }`.
 */

interface PMNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
}

const BLOCKS = new Set(["paragraph", "heading", "listItem", "blockquote", "codeBlock"]);

function walk(node: PMNode, visit: (n: PMNode) => void): void {
  visit(node);
  for (const child of node.content ?? []) walk(child, visit);
}

/** Ids of entries linked from the body, without duplicates. */
export function extractMentions(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const ids = new Set<string>();
  walk(body as PMNode, (n) => {
    if (n.type === "mention" && typeof n.attrs?.id === "string") ids.add(n.attrs.id);
  });
  return [...ids];
}

/** Plain text of the body, for search. Mentions contribute their label. */
export function extractText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const parts: string[] = [];
  const visit = (n: PMNode) => {
    if (n.type === "text" && n.text) parts.push(n.text);
    else if (n.type === "mention" && typeof n.attrs?.label === "string") parts.push(n.attrs.label);
    else if (n.type === "hardBreak") parts.push("\n");
    for (const c of n.content ?? []) visit(c);
    if (n.type && BLOCKS.has(n.type)) parts.push("\n");
  };
  visit(body as PMNode);
  return parts
    .join("")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** A body made of plain paragraphs, handy for seeding and tests. */
export function bodyFromText(text: string): unknown {
  return {
    type: "doc",
    content: text
      .split(/\n{2,}/)
      .filter(Boolean)
      .map((p) => ({ type: "paragraph", content: [{ type: "text", text: p }] })),
  };
}

/**
 * Build a body from light markup: paragraphs separated by blank lines, and
 * links written [[entry-id]] or [[entry-id|label]]. Used by fixtures and imports.
 */
export function bodyFromMarkup(markup: string, labelOf: (id: string) => string | undefined): unknown {
  const paragraph = (text: string) => {
    const content: PMNode[] = [];
    let last = 0;
    for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
      if (m.index > last) content.push({ type: "text", text: text.slice(last, m.index) });
      const id = (m[1] as string).trim();
      const label = m[2]?.trim() ?? labelOf(id) ?? id;
      content.push({ type: "mention", attrs: { id, label } });
      last = m.index + m[0].length;
    }
    if (last < text.length) content.push({ type: "text", text: text.slice(last) });
    return { type: "paragraph", content };
  };
  return {
    type: "doc",
    content: markup
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map(paragraph),
  };
}
