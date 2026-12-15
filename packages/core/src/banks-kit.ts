/** Short ways to write the starting library: a slot (a bank) and a group of blocks (its options). */
import type { Block, Slot } from "./blocks.js";

export interface SlotOptions {
  softLimit?: number;
  from?: string[];
  /** Opens only with one of these blocks (a nature, a calling, a form...). */
  when?: string[];
  levels?: string[];
  authorOnly?: boolean;
  default?: string;
  /** Picks flow down to children that pick nothing here (true unless said otherwise). */
  inherit?: boolean;
}

export const slot = (
  sort: number,
  id: string,
  name: string,
  appliesTo: string[],
  group: string,
  mode: "one" | "many",
  opts: SlotOptions = {},
): Slot => ({
  id,
  name,
  appliesTo,
  group,
  mode,
  from: opts.from ?? [],
  sort,
  when: opts.when ?? [],
  levels: opts.levels ?? [],
  authorOnly: opts.authorOnly ?? false,
  inherit: opts.inherit ?? true,
  ...(opts.softLimit ? { softLimit: opts.softLimit } : {}),
  ...(opts.default ? { default: opts.default } : {}),
});

export type B = [id: string, name: string, meaning: string, extra?: Partial<Block>];

export const group = (slotId: string, items: B[], kind?: string): Block[] =>
  items.map(([id, name, meaning, extra]) => ({
    id,
    name,
    meaning,
    slot: slotId,
    incompatible: [],
    hidden: false,
    suggestedWith: [],
    ...(kind ? { kind } : {}),
    ...extra,
  }));

/** Options that are only names: "Destitute", "Poor"... with a short meaning each. */
export const names = (
  prefix: string,
  items: [name: string, meaning: string, extra?: Partial<Block>][],
): B[] =>
  items.map(
    ([name, meaning, extra]) =>
      [
        `${prefix}-${name
          .toLowerCase()
          .normalize("NFD")
          .replace(/\p{M}/gu, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")}`,
        name,
        meaning,
        ...(extra ? [extra] : []),
      ] as B,
  );
