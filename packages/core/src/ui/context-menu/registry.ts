// The context menu registry. Each feature adds sections: a list of items for one kind of target
// (a selection, an empty spot on a page, the empty canvas) in one band. Bands follow the spec's
// "Menu konteks" order, top to bottom, with a separator between them; later issues add their
// sections to the band they belong in (clipboard to `edit`, align to `align`, …).

import type { ContextTarget } from '../../context/target';
import { isItem, type MenuContext, type MenuEntry, SEPARATOR } from './model';

export type TargetKind = ContextTarget['kind'];

/** Bands per target, top first. Sections in one band are one group between separators. */
export const BANDS = {
  selection: {
    /** Actions for the kind of block: text, shapes and lines, to-do lists, table cells. */
    kind: 10,
    /** Cut, copy, paste, duplicate, save as sticker. */
    edit: 20,
    /** Copy to and move to another page or the canvas. */
    send: 30,
    /** Copy and paste style. */
    style: 40,
    arrange: 50,
    /** Align and distribute, with more than one block. */
    align: 60,
    /** Group and ungroup. */
    group: 70,
    lock: 80,
    export: 90,
    delete: 100,
  },
  page: { insert: 10, select: 20, paper: 30, page: 40, export: 50, delete: 60 },
  canvas: { insert: 10, select: 20, view: 30, background: 40, export: 50 },
} as const;

export interface MenuSection {
  /** Unique id. */
  id: string;
  target: TargetKind;
  /** One of `BANDS[target]`. */
  band: number;
  /** Order inside the band, low first; then the order sections were added. Default 0. */
  order?: number;
  /** The section's items for this menu, or null or [] when it has none. */
  items(context: MenuContext): MenuEntry[] | null;
}

export class MenuRegistry {
  readonly #sections: MenuSection[] = [];

  /** Adds a section. Returns a function that takes it out again. */
  add(section: MenuSection): () => void {
    if (this.#sections.some((s) => s.id === section.id)) {
      throw new Error(`Context menu section ${section.id} is already added`);
    }
    this.#sections.push(section);
    return () => {
      const i = this.#sections.indexOf(section);
      if (i >= 0) this.#sections.splice(i, 1);
    };
  }

  /** The menu for `context`: its target's sections by band and order, bands split by separators. */
  build(context: MenuContext): MenuEntry[] {
    const kind = context.event.target.kind;
    const sections = this.#sections
      .map((section, added) => ({ section, added }))
      .filter(({ section }) => section.target === kind)
      .sort(
        (a, b) =>
          a.section.band - b.section.band ||
          (a.section.order ?? 0) - (b.section.order ?? 0) ||
          a.added - b.added,
      );
    const out: MenuEntry[] = [];
    let band: number | null = null;
    for (const { section } of sections) {
      const items = section.items(context) ?? [];
      if (!items.some(isItem)) continue;
      if (band !== null && band !== section.band) out.push(SEPARATOR);
      band = section.band;
      out.push(...items);
    }
    return tidy(out);
  }
}

/** Drops separators at either end and doubled ones, here and in submenus. */
export function tidy(entries: readonly MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const entry of entries) {
    if (!isItem(entry)) {
      if (out.length > 0 && isItem(out[out.length - 1])) out.push(entry);
      continue;
    }
    out.push(entry.submenu ? { ...entry, submenu: tidy(entry.submenu) } : entry);
  }
  while (out.length > 0 && !isItem(out[out.length - 1])) out.pop();
  return out;
}
