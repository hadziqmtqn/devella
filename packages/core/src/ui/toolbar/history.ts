// Undo and Redo at the end of the toolbar, after Insert and a thin line (the prototype's): dimmed
// when there is nothing to undo or redo, with their shortcut in the tooltip. Only the public
// editor API: `undo`, `redo`, `canUndo`, `canRedo`.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { EDIT_SHORTCUTS } from '../../shortcuts/editing';
import { formatShortcut } from '../context-menu/shortcuts';
import { icon } from './icons';

export interface HistoryButtons {
  readonly buttons: readonly HTMLButtonElement[];
  /** Dims the buttons that have nothing to do. */
  update(): void;
}

/** Makes the two buttons with `make` (the toolbar's own button, for its keyboard order). */
export function historyButtons(
  doc: Document,
  editor: Editor,
  t: Translate,
  mac: boolean,
  make: (slot: string) => HTMLButtonElement,
): HistoryButtons {
  const parts = [
    { id: 'undo', run: () => editor.undo(), can: () => editor.canUndo() },
    { id: 'redo', run: () => editor.redo(), can: () => editor.canRedo() },
  ] as const;
  const buttons = parts.map(({ id, run }) => {
    const b = make(id);
    const label = t(`toolbar.${id}`);
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tip', label);
    b.setAttribute('data-key', formatShortcut(EDIT_SHORTCUTS[id], mac, t));
    b.setAttribute(
      'aria-keyshortcuts',
      id === 'undo' ? 'Control+Z Meta+Z' : 'Control+Shift+Z Meta+Shift+Z',
    );
    b.append(icon(doc, id));
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      run();
      editor.focus();
    });
    return b;
  });
  const update = () => {
    parts.forEach(({ can }, i) => {
      const b = buttons[i];
      if (!b) return;
      if (can()) b.removeAttribute('aria-disabled');
      else b.setAttribute('aria-disabled', 'true');
    });
  };
  update();
  return { buttons, update };
}
