// Renaming a page from its name above it: double-click, or F2 on the focused name. A field takes
// the name's place; Enter or leaving it renames the page (one undo step), Esc keeps the old name.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';

/** Opens the field over `label` for page `sheet`. `done` runs when the field closes. */
export function renamePage(
  label: HTMLElement,
  sheet: string,
  editor: Editor,
  t: Translate,
  done: () => void,
): void {
  const doc = label.ownerDocument;
  const page = editor.getDocument().sheets.find((s) => s.id === sheet);
  if (!page || !label.parentNode) return;
  const field = doc.createElement('input');
  field.className = 'devella-page-label-field';
  field.value = page.name;
  field.setAttribute('aria-label', t('pageLabel.renameLabel'));
  field.style.transform = label.style.transform;
  label.hidden = true;
  label.parentNode.insertBefore(field, label);
  field.focus?.();
  field.select?.();
  let open = true;
  const close = (save: boolean) => {
    if (!open) return;
    open = false;
    if (save) editor.renameSheet(sheet, field.value);
    field.remove();
    label.hidden = false;
    label.focus?.();
    done();
  };
  field.addEventListener('keydown', (event: KeyboardEvent) => {
    // Typing here is not the editor's keys.
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(false);
    }
  });
  field.addEventListener('pointerdown', (event) => event.stopPropagation());
  field.addEventListener('blur', () => close(true));
}
