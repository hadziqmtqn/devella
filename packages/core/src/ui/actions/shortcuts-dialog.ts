// The Keyboard shortcuts dialog (the prototype's keys card): a modal card over a dimmed editor with
// the groups from shortcut-list.ts in two columns where there is room. Esc, the close button or a
// press on the backdrop closes it, and focus goes back where it was.

import type { Translate } from '../../i18n';
import { icon } from '../toolbar/icons';
import { shortcutGroups } from './shortcut-list';

let dialogs = 0;

/** Opens the dialog in `root`. Returns a function that closes it. */
export function openShortcutsDialog(root: HTMLElement, t: Translate, mac: boolean): () => void {
  const doc = root.ownerDocument;
  const scope = (root.getRootNode?.() ?? doc) as Document | ShadowRoot;
  const before = (scope.activeElement ?? null) as HTMLElement | null;
  dialogs += 1;
  const titleId = `devella-keys-title-${dialogs}`;
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text?: string,
  ) => {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const backdrop = make('div', 'devella-keys-backdrop');
  const card = make('div', 'devella-keys');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', titleId);
  const head = make('div', 'devella-keys-head');
  const title = make('h2', '', t('shortcuts.title'));
  title.id = titleId;
  const close = make('button', 'devella-keys-close');
  close.type = 'button';
  close.setAttribute('aria-label', t('shortcuts.close'));
  close.append(icon(doc, 'close'));
  head.append(title, close);
  const groups = make('div', 'devella-keys-groups');
  for (const group of shortcutGroups(t, mac)) {
    const section = make('section', 'devella-keys-group');
    const list = make('dl', '');
    for (const row of group.rows) {
      const term = make('dt', '');
      term.append(make('kbd', '', row.keys));
      list.append(term, make('dd', '', row.label));
    }
    section.append(make('h3', '', group.title), list);
    groups.append(section);
  }
  card.append(head, groups);
  backdrop.append(card);
  root.append(backdrop);
  close.focus?.();

  let open = true;
  const done = () => {
    if (!open) return;
    open = false;
    backdrop.remove();
    before?.focus?.({ preventScroll: true });
  };
  close.addEventListener('click', done);
  backdrop.addEventListener('pointerdown', (event) => {
    if (event.target === backdrop) done();
  });
  card.addEventListener('keydown', (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      // The close button is the only control: Tab stays on it.
      if (event.key === 'Escape') done();
    }
  });
  return done;
}
