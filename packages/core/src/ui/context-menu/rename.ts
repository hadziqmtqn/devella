// Rename (page): a small name field where the menu was. Enter or a click elsewhere keeps the new
// name, Esc keeps the old one.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { readBounds } from '../bounds';
import { placeMenu } from './placement';

/** Opens the field for page `id` at point `at` of `root`. Returns a function that closes it. */
export function openRename(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  id: string,
  at: { x: number; y: number },
  closed: () => void,
): () => void {
  const sheet = editor.getDocument().sheets.find((s) => s.id === id);
  if (!sheet) {
    closed();
    return () => {};
  }
  const doc = root.ownerDocument;
  const box = doc.createElement('div');
  box.className = 'devella-rename';
  const input = doc.createElement('input');
  input.type = 'text';
  input.value = sheet.name;
  input.setAttribute('aria-label', t('menu.renameLabel'));
  input.setAttribute('data-rename', id);
  box.append(input);
  root.append(box);
  const place = placeMenu(at, box.getBoundingClientRect(), readBounds(root));
  box.style.left = `${place.x}px`;
  box.style.top = `${place.y}px`;

  let open = true;
  const close = (keep: boolean, refocus: boolean) => {
    if (!open) return;
    open = false;
    if (keep) editor.renameSheet(id, input.value);
    box.remove();
    closed();
    if (refocus) editor.focus();
  };
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      close(true, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(false, true);
    }
  });
  input.addEventListener('blur', () => close(true, false));
  input.focus({ preventScroll: true });
  input.select();
  return () => close(true, false);
}
