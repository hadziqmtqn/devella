// Asking for the page menu from a part of the built-in UI rather than the canvas (a page name, a
// row of the Pages panel): a right click, a long press on a touch screen (iPadOS Safari sends no
// `contextmenu` for it), or Shift + F10 and the menu key, as on the canvas (context/requests.ts).

import { LONG_PRESS_MS, LongPress, type Timers } from '../../context/long-press';
import type { ContextSource } from '../../context/target';
import type { Point } from '../../model/geometry';

/** Opens the menu of page `sheet` at viewport point `client` (`clientX`, `clientY`). */
export type PageMenuOpener = (sheet: string, client: Point, source: ContextSource) => void;

export interface MenuRequestHost {
  /**
   * The page a request at `node` is for, and the element it belongs to (the keyboard opens the
   * menu at that element); null leaves the request to the browser (a text field, say).
   */
  target(node: EventTarget | null): { sheet: string; el: HTMLElement } | null;
  open: PageMenuOpener;
  /** True while a press is a drag instead: a long press does nothing. */
  busy?(): boolean;
  timers?: Timers;
  now?(): number;
}

/**
 * After a long press or a key opened the menu, the browser may send its own `contextmenu` for the
 * same press or key; within this many ms it is ignored.
 */
const DEDUPE_MS = 700;

/** Listens on `el` for menu requests. Returns a function that stops. */
export function bindMenuRequests(el: HTMLElement, host: MenuRequestHost): () => void {
  const win = el.ownerDocument.defaultView;
  const timers: Timers = host.timers ?? {
    setTimeout: (fn, ms) => (win ?? globalThis).setTimeout(fn, ms),
    clearTimeout: (handle) => (win ?? globalThis).clearTimeout(handle as number),
  };
  const now = host.now ?? (() => Date.now());
  let opened = Number.NEGATIVE_INFINITY;
  // The click a finger makes when it lifts after a long press: it must not also show the page.
  let swallowClick = false;
  // What the press began on. Read when the press starts: once an event has been dispatched in a
  // shadow root, the browser clears its `target`.
  let pressed: EventTarget | null = null;

  const longPress = new LongPress(el, timers, (event) => {
    if (host.busy?.()) return;
    const found = host.target(pressed);
    if (!found) return;
    opened = now();
    swallowClick = true;
    host.open(found.sheet, { x: event.clientX, y: event.clientY }, 'touch');
  });

  const onMenu = (event: MouseEvent) => {
    const found = host.target(event.target);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    // The browser's long-press menu came before ours: open ours now.
    if (longPress.fireNow()) return;
    if (now() - opened < DEDUPE_MS) return;
    host.open(found.sheet, { x: event.clientX, y: event.clientY }, 'pointer');
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const asked = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
    if (!asked) return;
    const found = host.target(event.target);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    opened = now();
    const box = found.el.getBoundingClientRect();
    host.open(found.sheet, { x: box.left + 8, y: box.bottom }, 'keyboard');
  };
  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    swallowClick = false;
    pressed = event.target;
  };
  const onClick = (event: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    // Only the click of the press that opened the menu, not a later one.
    if (now() - opened > LONG_PRESS_MS * 4) return;
    event.preventDefault();
    event.stopPropagation();
  };

  el.addEventListener('contextmenu', onMenu);
  el.addEventListener('keydown', onKey);
  el.addEventListener('pointerdown', onDown, true);
  el.addEventListener('click', onClick, true);
  return () => {
    longPress.destroy();
    el.removeEventListener('contextmenu', onMenu);
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('pointerdown', onDown, true);
    el.removeEventListener('click', onClick, true);
  };
}
