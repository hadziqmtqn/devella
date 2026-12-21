// What a page name does under the pointer and keys (select tool only): a tap or a click selects
// the page, which opens the settings panel for it; a drag (past 3 px with the mouse, 10 px with a
// finger or a pen) moves the page, with the blocks on it, as one undo step (free layout; notebook
// layout places pages itself), and opens nothing; a double click or F2 renames it; Enter or Space
// selects it from the keyboard. With the context menu, a right click, a long press, or Shift + F10
// opens the page menu (Delete page is there).
//
// The prototype selects on the press. Here the press waits to see whether it becomes a drag (#266):
// otherwise moving a page always opens its settings, which on a phone cover most of the canvas.

import type { Editor } from '../../api';
import { bindMenuRequests, type PageMenuOpener } from '../context-menu/requests';

/** Px the mouse moves before a press on a name becomes a drag. */
export const DRAG_THRESHOLD = 3;
/** Px a finger or a pen moves before a press on a name becomes a drag: a tap wobbles more. */
export const TOUCH_DRAG_THRESHOLD = 10;

/** Px the pointer of `pointerType` moves before a press becomes a drag. */
export function dragThreshold(pointerType: string): number {
  return pointerType === 'touch' || pointerType === 'pen' ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD;
}

export interface LabelActions {
  /** Selects page `sheet` (and shows its settings). */
  select(sheet: string): void;
  /** `keyboard`: started with F2, so focus goes back to the name afterwards. */
  rename(label: HTMLElement, sheet: string, keyboard: boolean): void;
  /** Opens the page menu; absent without the context menu. */
  menu?: PageMenuOpener;
}

let drags = 0;

/** Listens on `label`, the name of page `sheet`. Returns a function that stops. */
export function bindLabel(
  label: HTMLElement,
  sheet: string,
  editor: Editor,
  actions: LabelActions,
): () => void {
  let drag: {
    pointer: number;
    x: number;
    y: number;
    from: { x: number; y: number };
    threshold: number;
    moved: boolean;
    /** A long press opened the page menu: lifting the finger then selects nothing. */
    menu: boolean;
    gesture: string;
  } | null = null;

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    // No focus ring from the mouse: the editor keeps the focus (so Ctrl/Cmd + Z undoes the move);
    // the keyboard reaches the name with Tab.
    editor.focus();
    const page = editor.getDocument().sheets.find((s) => s.id === sheet);
    if (!page) return;
    drags += 1;
    drag = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: { x: page.x, y: page.y },
      threshold: dragThreshold(event.pointerType),
      moved: false,
      menu: false,
      gesture: `page-move-${drags}`,
    };
    label.setPointerCapture?.(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < drag.threshold) return;
    if (!drag.moved) label.setAttribute('data-dragging', '');
    drag.moved = true;
    const zoom = editor.getViewport().zoom;
    editor.moveSheet(
      sheet,
      { x: drag.from.x + dx / zoom, y: drag.from.y + dy / zoom },
      { gesture: drag.gesture },
    );
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const tapped = event.type === 'pointerup' && !drag.moved && !drag.menu;
    drag = null;
    label.removeAttribute('data-dragging');
    label.releasePointerCapture?.(event.pointerId);
    if (tapped) actions.select(sheet);
  };
  const onDouble = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    actions.rename(label, sheet, false);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      actions.select(sheet);
    } else if (event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      actions.rename(label, sheet, true);
    }
  };
  // Without the context menu, a right click selects the page rather than showing the browser's
  // menu over the canvas.
  const onMenu = (event: MouseEvent) => {
    event.preventDefault();
    actions.select(sheet);
  };
  const menu = actions.menu;
  const offMenu = menu
    ? bindMenuRequests(label, {
        target: () => ({ sheet, el: label }),
        open: (target, client, source) => {
          if (drag) drag.menu = true;
          menu(target, client, source);
        },
        busy: () => drag?.moved === true,
      })
    : null;
  label.addEventListener('pointerdown', onDown);
  label.addEventListener('pointermove', onMove);
  label.addEventListener('pointerup', onUp);
  label.addEventListener('pointercancel', onUp);
  label.addEventListener('dblclick', onDouble);
  label.addEventListener('keydown', onKey);
  if (!offMenu) label.addEventListener('contextmenu', onMenu);
  return () => {
    offMenu?.();
    label.removeEventListener('pointerdown', onDown);
    label.removeEventListener('pointermove', onMove);
    label.removeEventListener('pointerup', onUp);
    label.removeEventListener('pointercancel', onUp);
    label.removeEventListener('dblclick', onDouble);
    label.removeEventListener('keydown', onKey);
    label.removeEventListener('contextmenu', onMenu);
  };
}
