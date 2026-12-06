// Keys and other editing input while reading. Page keys turn pages and Esc leaves; every other
// key stops at the editor's container, so neither the editor's shortcuts nor the built-in UI's
// (find, settings, export) act on a page that is only being read. Paste, cut and dropped files do
// not reach the document either. Keys typed in a text field, Tab, and Enter or Space on a button
// keep their usual meaning.

import { isEditable } from '../input/controller';
import { type PageTurn, readingKey } from './navigation';

export interface ReadingKeyHost {
  /** Whether reading mode is on. */
  active(): boolean;
  turn(turn: PageTurn): void;
  exit(): void;
}

const CONTROLS = 'button, a[href], summary, select, [role="button"], [role="menuitem"]';

function targetOf(event: Event): Element | null {
  return (event.composedPath?.()[0] ?? event.target) as Element | null;
}

const onControl = (target: Element | null) =>
  typeof target?.closest === 'function' && target.closest(CONTROLS) !== null;

/**
 * Listens on `container` in the capture phase, ahead of the editor's own key handling (bind it
 * before the rest). Returns a function that stops listening.
 */
export function bindReadingKeys(container: HTMLElement, host: ReadingKeyHost): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (!host.active() || event.isComposing) return;
    const target = targetOf(event);
    if (isEditable(target) || event.key === 'Tab') return;
    event.stopImmediatePropagation();
    // The button's own press (its default action) still happens.
    if ((event.key === 'Enter' || event.key === ' ') && onControl(target)) return;
    const action = readingKey(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'exit') host.exit();
    else host.turn(action);
  };
  const onEdit = (event: Event) => {
    if (!host.active() || isEditable(targetOf(event))) return;
    event.stopImmediatePropagation();
    if (event.type === 'dragover' || event.type === 'drop') {
      event.preventDefault(); // not the browser opening the file instead
      const data = (event as DragEvent).dataTransfer;
      if (data) data.dropEffect = 'none';
    }
  };
  const edits = ['paste', 'cut', 'dragover', 'drop'];
  container.addEventListener('keydown', onKey, true);
  for (const type of edits) container.addEventListener(type, onEdit, true);
  return () => {
    container.removeEventListener('keydown', onKey, true);
    for (const type of edits) container.removeEventListener(type, onEdit, true);
  };
}
