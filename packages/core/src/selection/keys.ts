// Keyboard shortcuts for the selection and history, from the spec's list: arrows nudge (Shift for
// 10 px), Delete or Backspace deletes, Ctrl/Cmd + D duplicates, Ctrl/Cmd + Z undoes and
// Ctrl/Cmd + Shift + Z redoes, Esc clears the selection. They listen on the editor's container,
// so they act only while focus is inside this editor, and never while typing in a text field.

import { isEditable } from '../input/controller';

/** Px an arrow key moves the selection, and with Shift. */
export const NUDGE = { step: 1, shift: 10 } as const;

export interface KeyActions {
  /** A drag is in progress: edits wait until it ends (Esc then cancels the drag). */
  busy(): boolean;
  hasSelection(): boolean;
  undo(): void;
  redo(): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  /** `repeat`: the key is held down, so this continues the last nudge's undo step. */
  nudge(dx: number, dy: number, repeat: boolean): void;
  clearSelection(): void;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Listens for the shortcuts on `target`. Returns a function that stops listening. */
export function bindKeys(target: EventTarget, actions: KeyActions): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || actions.busy()) return;
    if (isEditable(event.composedPath?.()[0] ?? event.target)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key;

    if (mod) {
      if (event.altKey) return;
      const lower = key.toLowerCase();
      if (lower === 'z') {
        event.preventDefault();
        if (event.shiftKey) actions.redo();
        else actions.undo();
      } else if (lower === 'd' && !event.shiftKey && actions.hasSelection()) {
        event.preventDefault(); // not the browser's bookmark dialog
        actions.duplicateSelection();
      }
      return;
    }
    if (event.altKey || !actions.hasSelection()) return;

    const arrow = ARROWS[key];
    if (arrow) {
      event.preventDefault(); // no page scroll
      const d = event.shiftKey ? NUDGE.shift : NUDGE.step;
      actions.nudge(arrow[0] * d, arrow[1] * d, event.repeat);
    } else if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      actions.deleteSelection();
    } else if (key === 'Escape') {
      actions.clearSelection();
    }
  };
  target.addEventListener('keydown', onKey as EventListener);
  return () => target.removeEventListener('keydown', onKey as EventListener);
}
