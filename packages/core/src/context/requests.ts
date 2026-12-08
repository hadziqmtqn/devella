// Asking for a context menu: a right click (the `contextmenu` event), a long press on a touch
// screen, or Shift + F10 and the menu key. Each one ends what a press or typing was doing, applies
// the selection rules, and fires the editor's `contextmenu` event, which the built-in UI (or the
// host) answers with a menu. While nothing listens, the browser's own menu opens as usual.

import { isEditable } from '../input/controller';
import { screenToWorld, worldToScreen } from '../input/viewport';
import type { Point } from '../model/geometry';
import { canvasRect } from '../render/canvas';
import type { SpatialIndex } from '../render/spatial';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { LongPress, type Timers } from './long-press';
import { type ContextMenuEvent, type ContextSource, keyboardTarget, targetAt } from './target';

/**
 * After a long press or a key opened a menu, the browser may send its own `contextmenu` for the
 * same press or key; within this many ms it is ignored.
 */
export const CONTEXT_DEDUPE_MS = 700;

export interface ContextHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  readonly svg: SVGSVGElement;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  /** The canvas size in px, or null before it is laid out. */
  size(): { width: number; height: number } | null;
  /** Drops the drag or box selection a press started. */
  cancelGesture(): void;
  /** Ends typing, keeping the text. */
  commit(): void;
  /** True while no menu may open (reading mode): the browser's own menu shows instead. */
  paused?(): boolean;
  timers?: Timers;
  now?(): number;
}

export class ContextRequests {
  readonly #host: ContextHost;
  readonly #listeners = new Set<(event: ContextMenuEvent) => void>();
  readonly #longPress: LongPress;
  readonly #now: () => number;
  // When a long press or a key last opened a menu.
  #opened = Number.NEGATIVE_INFINITY;
  readonly #onContextMenu = (event: Event) => this.#native(event as MouseEvent);

  constructor(host: ContextHost) {
    this.#host = host;
    this.#now = host.now ?? (() => Date.now());
    const win: Timers = host.svg.ownerDocument.defaultView ?? globalThis;
    const timers: Timers = host.timers ?? {
      setTimeout: (fn, ms) => win.setTimeout(fn, ms),
      clearTimeout: (handle) => win.clearTimeout(handle),
    };
    this.#longPress = new LongPress(host.svg, timers, (event) => {
      if (this.#listeners.size === 0 || host.paused?.()) return;
      this.#opened = this.#now();
      this.#open(this.#screen(event), 'touch');
    });
    host.svg.addEventListener('contextmenu', this.#onContextMenu);
  }

  /** Listens for menu requests. Returns a function that stops listening. */
  on(listener: (event: ContextMenuEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Shift + F10 or the menu key: a menu for the selection, or for what is in the middle of the
   * screen. Returns false when nothing listens, so the key does what it did before.
   */
  keyboard(): boolean {
    if (this.#listeners.size === 0 || this.#host.paused?.()) return false;
    const { store, selection } = this.#host;
    this.#host.commit();
    this.#host.cancelGesture();
    const size = this.#host.size();
    const doc = store.document;
    const middle = size ? { x: size.width / 2, y: size.height / 2 } : { x: 0, y: 0 };
    const { target, at } = keyboardTarget(doc, selection.ids, screenToWorld(doc.viewport, middle));
    const screen = worldToScreen(doc.viewport, at);
    // Inside the canvas, even when the selection is partly off screen.
    const inside = size
      ? {
          x: Math.min(Math.max(screen.x, 0), size.width),
          y: Math.min(Math.max(screen.y, 0), size.height),
        }
      : screen;
    this.#opened = this.#now();
    this.#emit({
      screen: inside,
      world: screenToWorld(doc.viewport, inside),
      target,
      source: 'keyboard',
    });
    return true;
  }

  destroy(): void {
    this.#longPress.destroy();
    this.#host.svg.removeEventListener('contextmenu', this.#onContextMenu);
    this.#listeners.clear();
  }

  #native(event: MouseEvent): void {
    if (this.#listeners.size === 0 || this.#host.paused?.()) return;
    // Typing keeps the browser's menu: spelling suggestions and input methods live there.
    if (isEditable(event.composedPath?.()[0] ?? event.target)) return;
    event.preventDefault();
    // The browser's long-press menu came before ours: open ours now.
    if (this.#longPress.fireNow()) return;
    if (this.#now() - this.#opened < CONTEXT_DEDUPE_MS) return;
    this.#open(this.#screen(event), 'pointer');
  }

  #open(screen: Point, source: ContextSource): void {
    const { store, selection } = this.#host;
    this.#host.cancelGesture();
    this.#host.commit();
    const doc = store.document;
    const world = screenToWorld(doc.viewport, screen);
    const found = targetAt(doc, this.#host.index(), world, selection.ids);
    selection.set(found.selection, doc);
    this.#emit({ screen, world, target: found.target, source });
  }

  #emit(event: ContextMenuEvent): void {
    for (const listener of [...this.#listeners]) listener(event);
  }

  #screen(event: MouseEvent): Point {
    const rect = canvasRect(this.#host.svg);
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
}
