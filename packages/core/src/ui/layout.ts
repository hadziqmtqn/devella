// Sizes the floating parts of the built-in UI place themselves by: the editor's and the toolbar's.
// Reading them forces a layout (in WebKit, of every SVG node after a pan), so they are measured
// again only after a resize, never once per frame while the canvas pans.

import type { Box } from '../model/geometry';

export interface ToolbarBox extends Box {
  /** The toolbar sits at the bottom (narrow screens). */
  bottom: boolean;
}

export class UiLayout {
  readonly #root: HTMLElement;
  readonly #observer: ResizeObserver | null;
  readonly #listeners = new Set<() => void>();
  #host: { width: number; height: number } | null = null;
  #toolbar: ToolbarBox | null | undefined;
  #watched: Element | null = null;

  constructor(root: HTMLElement) {
    this.#root = root;
    const win = root.ownerDocument.defaultView;
    this.#observer = win?.ResizeObserver
      ? new win.ResizeObserver(() => {
          this.#host = null;
          this.#toolbar = undefined;
          for (const listener of [...this.#listeners]) listener();
        })
      : null;
    this.#observer?.observe(root);
  }

  /** The editor's size, px. */
  host(): { width: number; height: number } {
    if (this.#host && this.#observer) return this.#host;
    const r = rectOf(this.#root);
    this.#host = { width: r.width, height: r.height };
    return this.#host;
  }

  /** The toolbar's box, px from the editor's top-left corner, or null without a toolbar. */
  toolbar(): ToolbarBox | null {
    if (this.#toolbar !== undefined && this.#observer) return this.#toolbar;
    const bar = [...this.#root.children].find((el) => el.className === 'devella-toolbar') ?? null;
    if (bar !== this.#watched) {
      if (this.#watched) this.#observer?.unobserve(this.#watched);
      if (bar) this.#observer?.observe(bar);
      this.#watched = bar;
    }
    if (!bar) {
      this.#toolbar = null;
      return null;
    }
    const r = rectOf(bar);
    const o = rectOf(this.#root);
    this.#toolbar = {
      x: r.left - o.left,
      y: r.top - o.top,
      width: r.width,
      height: r.height,
      bottom: bar.getAttribute('data-size') === 'bottom',
    };
    return this.#toolbar;
  }

  /** Calls `listener` after the editor or the toolbar changed size. */
  on(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  destroy(): void {
    this.#observer?.disconnect();
    this.#listeners.clear();
  }
}

// Where `el` is on the page; zero where it is not laid out (or there is no layout, as in tests).
function rectOf(el: Element): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect?.();
  return r ?? { left: 0, top: 0, width: 0, height: 0 };
}
