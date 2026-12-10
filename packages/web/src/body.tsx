/** Render a stored rich-text body (TipTap / ProseMirror JSON) as React, with links to other entries. */
import type { ReactNode } from "react";
import { Link } from "react-router";

interface Node {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: Node[];
}

export interface BodyLinks {
  /** Where a mention of this entry id leads. */
  href: (id: string) => string;
  /** Name of a mentioned entry at the time cursor, and whether it still exists. */
  links: Record<string, { name: string; exists: boolean }>;
}

export function Body({ body, ...ctx }: { body: unknown } & BodyLinks) {
  if (!body || typeof body !== "object") return null;
  return <div className="body">{render(body as Node, ctx, "0")}</div>;
}

function children(node: Node, ctx: BodyLinks, key: string): ReactNode[] {
  return (node.content ?? []).map((c, i) => render(c, ctx, `${key}.${i}`));
}

function render(node: Node, ctx: BodyLinks, key: string): ReactNode {
  switch (node.type) {
    case "doc":
      return <>{children(node, ctx, key)}</>;
    case "paragraph":
      return <p key={key}>{children(node, ctx, key)}</p>;
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level ?? 2), 2), 4);
      const Tag = `h${level}` as "h2" | "h3" | "h4";
      return <Tag key={key}>{children(node, ctx, key)}</Tag>;
    }
    case "bulletList":
      return <ul key={key}>{children(node, ctx, key)}</ul>;
    case "orderedList":
      return <ol key={key}>{children(node, ctx, key)}</ol>;
    case "listItem":
      return <li key={key}>{children(node, ctx, key)}</li>;
    case "blockquote":
      return <blockquote key={key}>{children(node, ctx, key)}</blockquote>;
    case "hardBreak":
      return <br key={key} />;
    case "horizontalRule":
      return <hr key={key} />;
    case "mention": {
      const id = String(node.attrs?.id ?? "");
      const link = ctx.links[id];
      const label = link?.name ?? String(node.attrs?.label ?? id);
      if (link && !link.exists)
        return (
          <span key={key} className="mention missing" title="This entry was deleted">
            {label}
          </span>
        );
      return (
        <Link key={key} className="mention" to={ctx.href(id)}>
          {label}
        </Link>
      );
    }
    case "text": {
      let out: ReactNode = node.text ?? "";
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") out = <strong>{out}</strong>;
        else if (mark.type === "italic") out = <em>{out}</em>;
        else if (mark.type === "strike") out = <s>{out}</s>;
        else if (mark.type === "code") out = <code>{out}</code>;
        else if (
          mark.type === "link" &&
          typeof mark.attrs?.href === "string" &&
          /^https?:/.test(mark.attrs.href)
        )
          out = (
            <a href={mark.attrs.href} target="_blank" rel="noreferrer">
              {out}
            </a>
          );
      }
      return <span key={key}>{out}</span>;
    }
    default:
      return <span key={key}>{children(node, ctx, key)}</span>;
  }
}
