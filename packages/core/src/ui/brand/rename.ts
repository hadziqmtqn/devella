// Renaming the document from the brand bar (the prototype's "Double-click to rename"): a
// double-click on the title, or Enter, Space or F2 on it when focused, puts a text field in its
// place. Enter or leaving the field keeps the name (`editor.setTitle`, one undo step); Esc keeps
// the old one. An empty name keeps the old one too. The field is wider than a short title, so the
// bars across the top are fitted as soon as it opens or closes (`changed`): the field gets the
// room there is (top-bars.ts). Left to their ResizeObserver, the bar would change size in the
// observer's own callback, which is a page error (#330). A press elsewhere keeps the name at once,
// and closes the field when it is over (press.ts).

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { MAX_TITLE_LENGTH } from '../../pages/commands';
import { hasFocus } from '../focus';
import { type PressWatch, watchPress } from './press';

/**
 * Makes `title` (in `bar`) renamable; `changed` is called when the field has opened or closed.
 * Returns a function that stops.
 */
export function renamableTitle(
  bar: HTMLElement,
  title: HTMLButtonElement,
  editor: Editor,
  t: Translate,
  changed: () => void,
): () => void {
  const doc = bar.ownerDocument;
  title.tabIndex = 0;
  title.setAttribute('aria-label', t('brand.rename', { title: editor.getDocument().title }));
  title.setAttribute('data-tip', t('brand.renameTip'));
  let field: HTMLInputElement | null = null;
  let press: PressWatch | null = null;

  // `keyboard`: the focus goes back to the title when the field closes; else to the canvas, where a
  // mouse user goes on, unless Tab leaves the field.
  const open = (keyboard: boolean) => {
    if (field) return;
    let toTitle = keyboard;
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
    const watch = watchPress(doc.defaultView);
    press = watch;
    const remove = () => {
      watch.stop();
      input.remove();
      field = null;
      title.hidden = editor.getDocument().title.trim() === '';
      changed();
    };
    let done = false;
    const close = (keep: boolean, leaving = false) => {
      if (done) return;
      done = true;
      if (keep) editor.setTitle(input.value);
      if (leaving && watch.down) {
        // The focus stays where the press puts it.
        watch.after(remove);
        return;
      }
      remove();
      if (toTitle) title.focus?.();
      // A name too long for the bar leaves no title to focus.
      if (!toTitle || (!leaving && !hasFocus(title))) editor.focus();
    };
    input.addEventListener('keydown', (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      } else if (event.key === 'Tab') toTitle = true;
    });
    input.addEventListener('blur', () => close(true, true));
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== 'F2') return;
    event.preventDefault();
    event.stopPropagation();
    open(true);
  };
  // Space presses it as any button, and so does a screen reader (`detail` 0). A mouse or a finger
  // has to double-click: one click does nothing, nor does Space after it, meant for the canvas.
  let clicked = false;
  const onClick = (event: MouseEvent) => {
    if (event.detail > 0) clicked = true;
    else if (!clicked) open(true);
  };
  // Not when it loses the focus: Safari may give a clicked button none.
  const onFocus = () => {
    clicked = false;
  };
  const onDouble = () => open(false);
  title.addEventListener('dblclick', onDouble);
  title.addEventListener('click', onClick);
  title.addEventListener('focus', onFocus);
  title.addEventListener('keydown', onKey as EventListener);
  const off = editor.on('change', () => {
    title.setAttribute('aria-label', t('brand.rename', { title: editor.getDocument().title }));
  });
  return () => {
    off();
    title.removeEventListener('dblclick', onDouble);
    title.removeEventListener('click', onClick);
    title.removeEventListener('focus', onFocus);
    title.removeEventListener('keydown', onKey as EventListener);
    field?.remove();
    press?.stop();
  };
}
