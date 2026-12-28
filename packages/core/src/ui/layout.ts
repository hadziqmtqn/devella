// Sizes the floating parts of the built-in UI place themselves by: the editor's, the toolbar's,
// the find bar's, the Pages panel's and the settings panel's. Reading them forces a layout (in WebKit, of every SVG
// node after a pan), so they are measured again only after one of them changed size (opening a
// panel or the find bar does too), never once per frame while the canvas pans.

import { readInsets } from '../insets';
import type { Box } from '../model/geometry';
import type { Bounds } from './bounds';

/** The parts other UI keeps clear of, by class name. */
const PARTS = {
  toolbar: 'devella-toolbar',
  find: 'devella-find',
  pages: 'devella-pages',
  settings: 'devella-settings',
} as const;

export type UiPart = keyof typeof PARTS;

export type PartBox = Box;

export class UiLayout {
  readonly #root: HTMLElement;
  readonly #observer: ResizeObserver | null;
  readonly #listeners = new Set<() => void>();
  readonly #watched = new Map<UiPart, Element>();
  #host: Bounds | null = null;
  #boxes = new Map<UiPart, PartBox | null>();

  constructor(root: HTMLElement) {
    this.#root = root;
    const win = root.ownerDocument.defaultView;
    this.#observer = win?.ResizeObserver ? new win.ResizeObserver(() => this.changed()) : null;
    this.#observer?.observe(root);
  }

  /** Measures again and tells the listeners: a part moved, or changed size. */
  changed(): void {
    this.#host = null;
    this.#boxes = new Map();
    for (const listener of [...this.#listeners]) listener();
  }

  /** The editor's size and the insets kept clear at its edges, px. */
  host(): Bounds {
    if (this.#host && this.#observer) return this.#host;
    const r = rectOf(this.#root);
    this.#host = { width: r.width, height: r.height, insets: readInsets(this.#root) };
    return this.#host;
  }

  /** The toolbar's box, px from the editor's top-left corner, or null without a toolbar. */
  toolbar(): PartBox | null {
    return this.box('toolbar');
  }

  /** Where `part` is shown, px from the editor's top-left corner; null when it is hidden. */
  box(part: UiPart): PartBox | null {
    if (this.#observer && this.#boxes.has(part)) return this.#boxes.get(part) ?? null;
    const el = this.#find(part);
    let box: PartBox | null = null;
    if (el && !(el as HTMLElement).hidden) {
      const r = rectOf(el);
      const o = rectOf(this.#root);
      box = {
        x: r.left - o.left,
        y: r.top - o.top,
        width: r.width,
        height: r.height,
      };
    }
    this.#boxes.set(part, box);
    return box;
  }

  /** Calls `listener` after the editor or one of the parts changed size, or showed or hid. */
  on(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  destroy(): void {
    this.#observer?.disconnect();
    this.#listeners.clear();
  }

  // The part's element, watched for size changes once found.
  #find(part: UiPart): Element | null {
    const known = this.#watched.get(part);
    if (known?.parentNode === this.#root) return known;
    const el = [...this.#root.children].find((c) => c.className === PARTS[part]) ?? null;
    if (known) this.#observer?.unobserve(known);
    if (el) {
      this.#watched.set(part, el);
      this.#observer?.observe(el);
    } else {
      this.#watched.delete(part);
    }
    return el;
  }
}

// Where `el` is on the page; zero where it is not laid out (or there is no layout, as in tests).
function rectOf(el: Element): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect?.();
  return r ?? { left: 0, top: 0, width: 0, height: 0 };
}
