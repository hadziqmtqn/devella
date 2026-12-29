// Renaming the document from the brand bar (the prototype's "Double-click to rename"): a
// double-click on the title, or Enter or F2 on it when focused, puts a text field in its place.
// Enter or leaving the field keeps the name (`editor.setTitle`, one undo step); Esc keeps the old
// one. An empty name keeps the old one too. The field is wider than a short title, so the bars across
// the top are fitted as soon as it opens or closes (`changed`): the field gets the room there is
// (top-bars.ts). Left to their ResizeObserver, the bar would change size in the observer's own
// callback, which is a page error (#330).

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { MAX_TITLE_LENGTH } from '../../pages/commands';

/**
 * Makes `title` (in `bar`) renamable; `changed` is called when the field has opened or closed.
 * Returns a function that stops.
 */
export function renamableTitle(
  bar: HTMLElement,
  title: HTMLElement,
  editor: Editor,
  t: Translate,
  changed: () => void,
): () => void {
  const doc = bar.ownerDocument;
  title.tabIndex = 0;
  title.setAttribute('role', 'button');
  title.setAttribute('aria-label', t('brand.rename', { title: editor.getDocument().title }));
  title.setAttribute('data-tip', t('brand.renameTip'));
  let field: HTMLInputElement | null = null;

  const open = () => {
    if (field) return;
    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'devella-brand-field';
    input.value = editor.getDocument().title;
    input.maxLength = MAX_TITLE_LENGTH;
    input.setAttribute('aria-label', t('brand.renameLabel'));
    field = input;
    title.hidden = true;
    bar.insertBefore(input, title);
    changed();
    input.focus?.();
    input.select?.();
    let done = false;
    const close = (keep: boolean) => {
      if (done) return;
      done = true;
      if (keep) editor.setTitle(input.value);
      input.remove();
      field = null;
      title.hidden = editor.getDocument().title.trim() === '';
      changed();
      title.focus?.();
    };
    input.addEventListener('keydown', (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      }
    });
    input.addEventListener('blur', () => close(true));
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== 'F2') return;
    event.preventDefault();
    event.stopPropagation();
    open();
  };
  title.addEventListener('dblclick', open);
  title.addEventListener('keydown', onKey as EventListener);
  const off = editor.on('change', () => {
    title.setAttribute('aria-label', t('brand.rename', { title: editor.getDocument().title }));
  });
  return () => {
    off();
    title.removeEventListener('dblclick', open);
    title.removeEventListener('keydown', onKey as EventListener);
    field?.remove();
  };
}
