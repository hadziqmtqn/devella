// Keyboard shortcuts for tools, the selection and history, from the spec's list. The keys are in
// one registry, shortcuts/: single keys pick tools (tools.ts); Ctrl/Cmd + X, C, V, D, G,
// Shift + G, Alt + C, Alt + V, Z and Shift + Z cut, copy, paste, duplicate, group, ungroup, copy
// and paste style, undo and redo (editing.ts). Arrows nudge (Shift for 10 px) or, on a table
// with an active cell, move that cell (Shift still nudges; Alt moves its row or column; Esc
// lets go of the cell), Delete or
// Backspace deletes, Enter types into a selected text, note, shape or line label, Esc goes back
// to the select tool or clears the selection, Tab and Shift + Tab add a connected block to the
// right or left of a selected shape or note, and Shift + F10 or the menu key opens the context
// menu. They listen on the editor's container, so they act only while focus is inside this
// editor, and never while typing in a text field.

import type { ClipboardAction } from '../clipboard/events';
import { isEditable } from '../input/controller';
import { editAction } from '../shortcuts/editing';
import { type ShortcutTool, toolForKey } from '../shortcuts/tools';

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
  /**
   * An arrow without Shift: moves the selected table's active cell by `rows`, `cols`. Returns
   * false when there is none, and the arrow nudges.
   */
  moveCell(rows: number, cols: number): boolean;
  /**
   * Alt + arrow: moves the active cell's row up or down (`rows`) or its column left or right
   * (`cols`). Returns false when there is no active cell; true even at the table's edge, so the
   * key never goes back a page.
   */
  moveCellLine(rows: number, cols: number): boolean;
  /** Esc: lets go of the active cell. Returns false when there is none. */
  clearCell(): boolean;
  /** The active tool's id. */
  tool(): string;
  /** Whether this editor has `tool`: keys for tools a later milestone adds do nothing yet. */
  hasTool(tool: ShortcutTool): boolean;
  setTool(tool: ShortcutTool): void;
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
      const action = editAction(event);
      const selected = actions.hasSelection();
      switch (action) {
        case 'cut':
        case 'copy':
        case 'paste':
          // No preventDefault: the browser's cut, copy or paste event carries the clipboard.
          actions.clipboard(action);
          break;
        case 'group':
        case 'ungroup':
          if (!selected) break;
          event.preventDefault(); // not the browser's find-next
          actions.group(action);
          break;
        case 'copyStyle':
        case 'pasteStyle':
          if (!selected) break;
          event.preventDefault();
          actions.style(action === 'copyStyle' ? 'copy' : 'paste');
          break;
        case 'undo':
        case 'redo':
          event.preventDefault();
          if (action === 'redo') actions.redo();
          else actions.undo();
          break;
        case 'duplicate':
          if (!selected) break;
          event.preventDefault(); // not the browser's bookmark dialog
          actions.duplicateSelection();
          break;
      }
      return;
    }
    if (event.altKey) {
      const arrow = ARROWS[key];
      if (arrow && !event.shiftKey && actions.hasSelection()) {
        if (actions.moveCellLine(arrow[1], arrow[0])) event.preventDefault();
      }
      return;
    }

    const tool = event.shiftKey ? undefined : toolForKey(key);
    if (tool && actions.hasTool(tool)) {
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
      if (!event.shiftKey && actions.moveCell(arrow[1], arrow[0])) return;
      const d = event.shiftKey ? NUDGE.shift : NUDGE.step;
      actions.nudge(arrow[0] * d, arrow[1] * d, event.repeat);
    } else if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      actions.deleteSelection();
    } else if (key === 'Escape') {
      if (!actions.clearCell()) actions.clearSelection();
    }
  };
  target.addEventListener('keydown', onKey as EventListener);
  return () => target.removeEventListener('keydown', onKey as EventListener);
}
