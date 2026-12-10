/**
 * Rich-text editor for entry bodies. Type @ to link another entry; if none matches,
 * the last suggestion creates a draft entry with that name and links it.
 */
import { useLayoutEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import { api } from "../api.js";

interface Item {
  id: string;
  label: string;
  detail: string;
  create?: boolean;
}

export function Editor({
  world,
  value,
  onChange,
}: {
  world: string;
  value: unknown;
  onChange: (doc: unknown) => void;
}) {
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => {
    onChangeRef.current = onChange;
  });

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: false }),
      Mention.configure({
        HTMLAttributes: { class: "mention" },
        renderText: ({ node }) => String(node.attrs.label ?? node.attrs.id),
        renderHTML: ({ node, options }) => [
          "span",
          { ...options.HTMLAttributes, "data-type": "mention", "data-id": node.attrs.id },
          String(node.attrs.label ?? node.attrs.id),
        ],
        suggestion: {
          char: "@",
          allowSpaces: true,
          items: async ({ query }): Promise<Item[]> => {
            const q = query.trim();
            if (!q) return [];
            const hits = await api
              .search(world, q, 6)
              .then((r) => r.hits)
              .catch(() => []);
            const items: Item[] = hits.map((h) => ({ id: h.id, label: h.title, detail: h.type }));
            if (!hits.some((h) => h.title.toLowerCase() === q.toLowerCase()))
              items.push({ id: "", label: q, detail: "create a draft", create: true });
            return items;
          },
          command: ({ editor, range, props }) => {
            const item = props as unknown as Item;
            const insert = (id: string, label: string) =>
              editor
                .chain()
                .focus()
                .insertContentAt(range, [
                  { type: "mention", attrs: { id, label } },
                  { type: "text", text: " " },
                ])
                .run();
            if (!item.create) return insert(item.id, item.label);
            void api
              .createEntry(world, { type: "note", title: item.label, status: "draft" })
              .then(({ id }) => insert(id, item.label));
          },
          render: suggestionPopup,
        },
      }),
    ],
    content: (value as object | null) ?? "",
    onUpdate: ({ editor }) => onChangeRef.current(editor.getJSON()),
  });

  return <EditorContent editor={editor} className="editor" aria-label="Body" />;
}

/** A small list under the caret, driven by the keyboard or the mouse. */
function suggestionPopup() {
  let el: HTMLUListElement | null = null;
  let props: SuggestionProps<Item> | null = null;
  let active = 0;

  const draw = () => {
    if (!el || !props) return;
    el.replaceChildren(
      ...props.items.map((item, i) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === active));
        li.className = i === active ? "active" : "";
        li.textContent = item.create ? `Create draft “${item.label}”` : item.label;
        const small = document.createElement("small");
        small.textContent = item.create ? "" : ` ${item.detail}`;
        li.append(small);
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          props?.command(item as never);
        });
        return li;
      }),
    );
    el.hidden = props.items.length === 0;
    const rect = props.clientRect?.();
    if (rect) {
      el.style.left = `${rect.left + window.scrollX}px`;
      el.style.top = `${rect.bottom + window.scrollY + 4}px`;
    }
  };

  return {
    onStart: (p: SuggestionProps<Item>) => {
      props = p;
      active = 0;
      el = document.createElement("ul");
      el.className = "picker-list suggestion";
      el.setAttribute("role", "listbox");
      document.body.append(el);
      draw();
    },
    onUpdate: (p: SuggestionProps<Item>) => {
      props = p;
      active = Math.min(active, Math.max(p.items.length - 1, 0));
      draw();
    },
    onKeyDown: ({ event }: SuggestionKeyDownProps) => {
      if (!props || props.items.length === 0) return false;
      if (event.key === "ArrowDown") active = (active + 1) % props.items.length;
      else if (event.key === "ArrowUp") active = (active - 1 + props.items.length) % props.items.length;
      else if (event.key === "Enter" || event.key === "Tab") {
        const item = props.items[active];
        if (item) props.command(item as never);
        return true;
      } else if (event.key === "Escape") {
        el?.remove();
        el = null;
        return true;
      } else return false;
      draw();
      return true;
    },
    onExit: () => {
      el?.remove();
      el = null;
      props = null;
    },
  };
}
