// While a `.devella` file is being opened, whoever asked for it (the context menu, or the host's own
// button), its pictures go to the asset store first, which can take a while. A modal card says so
// and has a Cancel button. The editor behind it cannot be used meanwhile: what was done there would
// be lost to the file, or keep it from opening. Only the public editor API: the `activity` event
// and `cancelImport`.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { focusIsElsewhere, hasFocus } from '../focus';

/** Keys and the clipboard's events in the card are not for the editor, which acts on them. */
const KEPT = ['keydown', 'cut', 'copy', 'paste'] as const;

/** The card on screen. */
interface Card {
  has(event: Event): boolean;
  /** Takes it away; `leaving`: the editor goes as well, so the focus is not for it. */
  hide(leaving?: boolean): void;
}

/** Shows the card in `root` while a file is being opened. Returns a function that stops. */
export function mountOpening(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
): () => void {
  let name: string | null = null;
  let card: Card | null = null;
  const off = editor.on('activity', ({ opening }) => {
    // Also heard from within: the card takes the focus, which ends typing on the canvas.
    if (opening === name) return;
    name = opening;
    card?.hide();
    card = opening === null ? null : show(root, container, editor, t, opening);
  });
  // A menu left open behind the card takes Esc on the window, from when it opened. Listening since
  // before that, this one comes first.
  const win = root.ownerDocument.defaultView;
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !card?.has(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    editor.cancelImport();
  };
  win?.addEventListener('keydown', onEscape, true);
  return () => {
    off();
    win?.removeEventListener('keydown', onEscape, true);
    card?.hide(true);
  };
}

function show(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  name: string,
): Card {
  const doc = root.ownerDocument;
  const backdrop = doc.createElement('div');
  // Its look is that of the question before it (confirm.ts), and it only appears after a moment: with
  // pictures kept in the browser it is over by then.
  backdrop.className = 'devella-confirm-backdrop devella-opening';
  const card = doc.createElement('div');
  card.className = 'devella-confirm';
  card.tabIndex = -1;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const title = doc.createElement('h2');
  title.id = `devella-opening-${Math.random().toString(36).slice(2, 8)}`;
  title.textContent = name ? t('archive.opening', { name }) : t('archive.opening.unnamed');
  const text = doc.createElement('p');
  text.id = `${title.id}-text`;
  text.textContent = t('archive.opening.text');
  card.setAttribute('aria-labelledby', title.id);
  card.setAttribute('aria-describedby', text.id);
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.setAttribute('data-action', 'cancel');
  cancel.textContent = t('archive.opening.cancel');
  const actions = doc.createElement('div');
  actions.className = 'devella-confirm-actions';
  actions.append(cancel);
  card.append(title, text, actions);
  backdrop.append(card);

  cancel.addEventListener('click', () => editor.cancelImport());
  const has = (event: Event) => backdrop.contains(event.composedPath()[0] as Node);
  // Heard above the container, which takes some keys on their way down (the find bar's).
  const scope = root.getRootNode() as Document | ShadowRoot;
  const take = (event: Event) => {
    if (!has(event)) return;
    event.stopPropagation();
    const { key } = event as KeyboardEvent;
    if (event.type !== 'keydown' || (key !== 'Escape' && key !== 'Tab')) return;
    event.preventDefault();
    if (key === 'Tab') cancel.focus();
    else editor.cancelImport();
  };
  for (const type of KEPT) scope.addEventListener(type, take, true);
  // A press beside the card leaves the focus in it.
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target !== cancel) event.preventDefault();
  });
  // A file dropped here is not for the browser to open in place of the page.
  backdrop.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  });
  // The host's `focus()`, or Tab from the page: the canvas and the UI are not to be had now.
  const keep = (event: FocusEvent) => {
    const to = event.composedPath()[0] as Node;
    const behind = root.contains(to) || (to as Element).matches?.('svg.devella-canvas');
    if (behind && !has(event)) card.focus({ preventScroll: true });
  };
  container.addEventListener('focusin', keep, true);

  // Someone writing in a field of the host's page keeps the focus. A field of the editor does not:
  // what was typed there is in the document once it is left (which gives the focus to the canvas).
  const elsewhere = focusIsElsewhere(container);
  const before = scope.activeElement as HTMLElement | null;
  root.append(backdrop);
  // Not Cancel: the Enter that pressed Open may still be down.
  if (!elsewhere) card.focus({ preventScroll: true });

  const hide = (leaving = false) => {
    const had = hasFocus(backdrop);
    for (const type of KEPT) scope.removeEventListener(type, take, true);
    container.removeEventListener('focusin', keep, true);
    backdrop.remove();
    if (!had || leaving) return;
    // Back to a dialog or a field of the UI, when it is still there; else to the canvas.
    if (before && root.contains(before)) before.focus({ preventScroll: true });
    if (!before || !root.contains(before) || !hasFocus(before)) editor.focus();
  };
  return { has, hide };
}
