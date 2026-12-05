// Keyboard shortcuts for tools, the selection and history, from the spec's list: V, T and N pick
// the select, text and sticky note tools, R, O and D the rectangle, ellipse and diamond, L and A
// the line and arrow; arrows nudge (Shift for 10 px), Delete or Backspace deletes, Enter types
// into a selected text, note, shape or line label, Ctrl/Cmd + D duplicates, Ctrl/Cmd + X, C and V
// cut, copy and paste, Ctrl/Cmd + G groups and Ctrl/Cmd + Shift + G ungroups, Ctrl/Cmd + Alt + C
// and V copy and paste style, Ctrl/Cmd + Z undoes
// and Ctrl/Cmd + Shift + Z redoes, Esc goes back to the select tool or clears the selection, Tab
// and Shift + Tab add a connected block to the right or left of a selected shape or note, and
// Shift + F10 or the menu key opens the context menu. They
// listen on the editor's container, so they act only while focus is inside this editor, and never
// while typing in a text field.

import type { ClipboardAction } from '../clipboard/events';
import { isEditable } from '../input/controller';

/** Px an arrow key moves the selection, and with Shift. */
export const NUDGE = { step: 1, shift: 10 } as const;

/** Tools a single key picks. */
export type KeyTool =
  | 'select'
  | 'text'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow';

const TOOL_KEYS: Record<string, KeyTool> = {
  v: 'select',
  t: 'text',
  n: 'note',
  r: 'rect',
  o: 'ellipse',
  d: 'diamond',
  l: 'line',
  a: 'arrow',
};

export interface KeyActions {
  /** A drag is in progress: edits wait until it ends (Esc then cancels the drag). */
  busy(): boolean;
  hasSelection(): boolean;
  undo(): void;
  redo(): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  /**
   * Ctrl/Cmd + X, C or V. The browser's own clipboard event follows, so the key is not taken
   * from it (see clipboard/events.ts).
   */
  clipboard(action: ClipboardAction): void;
  /** Ctrl/Cmd + G (group) or Ctrl/Cmd + Shift + G (ungroup) the selection. */
  group(action: 'group' | 'ungroup'): void;
  /** Ctrl/Cmd + Alt + C copies the selected block's style, Ctrl/Cmd + Alt + V pastes it. */
  style(action: 'copy' | 'paste'): void;
  /** `repeat`: the key is held down, so this continues the last nudge's undo step. */
  nudge(dx: number, dy: number, repeat: boolean): void;
  clearSelection(): void;
  /** The active tool's id. */
  tool(): string;
  setTool(tool: KeyTool): void;
  /**
   * Starts typing into the selected text, note, shape label or line label. Returns false when
   * there is none to type in.
   */
  editSelection(): boolean;
  /**
   * Tab (Shift + Tab: `back`): adds a connected block next to the selected shape or note.
   * Returns false when there is none, and Tab moves the focus on as usual.
   */
  connect(back: boolean): boolean;
  /**
   * Shift + F10 or the menu key: opens the context menu for the selection, or for the middle of
   * the screen. Returns false when there is no menu, and the key does what it did before.
   */
  contextMenu(): boolean;
}

const CLIPBOARD_KEYS: Record<string, ClipboardAction> = { x: 'cut', c: 'copy', v: 'paste' };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const CONTROLS = 'button, a[href], summary, [role="button"], [role="menuitem"], [role="tab"]';

// Whether the key went to a button, link or the like rather than the canvas.
function onControl(event: KeyboardEvent): boolean {
  const target = (event.composedPath?.()[0] ?? event.target) as Element | null;
  return typeof target?.closest === 'function' && target.closest(CONTROLS) !== null;
}

/** Listens for the shortcuts on `target`. Returns a function that stops listening. */
export function bindKeys(target: EventTarget, actions: KeyActions): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || actions.busy()) return;
    if (isEditable(event.composedPath?.()[0] ?? event.target)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key;

    if (!mod && !event.altKey && (key === 'ContextMenu' || (key === 'F10' && event.shiftKey))) {
      if (actions.contextMenu()) event.preventDefault();
      return;
    }

    if (mod) {
      if (event.altKey) {
        // By code: on a Mac, Option changes the letter a key types.
        if (event.shiftKey || !actions.hasSelection()) return;
        if (event.code === 'KeyC' || event.code === 'KeyV') {
          event.preventDefault();
          actions.style(event.code === 'KeyC' ? 'copy' : 'paste');
        }
        return;
      }
      const lower = key.toLowerCase();
      const clip = CLIPBOARD_KEYS[lower];
      if (clip && !event.shiftKey) {
        // No preventDefault: the browser's cut, copy or paste event carries the clipboard.
        actions.clipboard(clip);
        return;
      }
      if (lower === 'g' && actions.hasSelection()) {
        event.preventDefault(); // not the browser's find-next
        actions.group(event.shiftKey ? 'ungroup' : 'group');
        return;
      }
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
    if (event.altKey) return;

    const tool = event.shiftKey ? undefined : TOOL_KEYS[key.toLowerCase()];
    if (tool) {
      event.preventDefault();
      actions.setTool(tool);
      return;
    }
    if (key === 'Escape' && actions.tool() !== 'select') {
      actions.setTool('select');
      return;
    }
    // Not typed into the textarea it opens.
    if (key === 'Enter' && !event.shiftKey && actions.editSelection()) {
      event.preventDefault();
      return;
    }
    // On a button or link, Tab moves the focus as everywhere else.
    if (key === 'Tab' && !onControl(event) && actions.connect(event.shiftKey)) {
      event.preventDefault();
      return;
    }
    if (!actions.hasSelection()) return;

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
