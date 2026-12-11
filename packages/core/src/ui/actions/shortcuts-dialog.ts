// The Keyboard shortcuts dialog, as the prototype's (11 Dec): one column, at most 460 px wide, over
// a dimmed editor. The title and a search field stay at the top and only the list scrolls. Each row
// is the description on the left and its keys on the right, wrapping inside the chip when long.
// The search is focused on opening and matches descriptions, keys (in words too: "cmd" finds ⌘)
// and group names, every word; groups without a match hide, and "No shortcuts match." shows when
// none do. Esc clears the search first, then closes; so do the close button and a press on the
// backdrop. Focus goes back where it was.

import type { Translate } from '../../i18n';
import { icon } from '../toolbar/icons';
import { shortcutGroups } from './shortcut-list';

let dialogs = 0;

/** Lowercase, with runs of spaces and "+" as one space: "ctrl+z" and "Ctrl + Z" are the same. */
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s+]+/g, ' ')
    .trim();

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
  const close = make('button', 'devella-keys-close');
  close.type = 'button';
  close.setAttribute('aria-label', t('shortcuts.close'));
  close.append(icon(doc, 'close'));
  const title = make('h2', '', t('shortcuts.title'));
  title.id = titleId;

  const field = make('div', 'devella-keys-search');
  const search = make('input', '');
  search.type = 'search';
  search.placeholder = t('shortcuts.search');
  search.setAttribute('aria-label', t('shortcuts.search'));
  search.setAttribute('autocomplete', 'off');
  search.spellcheck = false;
  field.append(icon(doc, 'search'), search);

  const list = make('div', 'devella-keys-groups');
  const sections: { section: HTMLElement; rows: { row: HTMLElement; text: string }[] }[] = [];
  for (const group of shortcutGroups(t, mac)) {
    const section = make('section', 'devella-keys-group');
    section.append(make('h3', '', group.title));
    const rows = group.rows.map((entry) => {
      const row = make('div', 'devella-keys-row');
      row.append(make('span', '', entry.label), make('kbd', '', entry.keys));
      section.append(row);
      return { row, text: normalize(`${entry.label} ${entry.keys} ${entry.words} ${group.title}`) };
    });
    sections.push({ section, rows });
    list.append(section);
  }
  const none = make('p', 'devella-keys-none', t('shortcuts.none'));
  none.hidden = true;
  list.append(none);

  const filter = () => {
    const terms = normalize(search.value ?? '')
      .split(' ')
      .filter(Boolean);
    let any = false;
    for (const { section, rows } of sections) {
      let shown = 0;
      for (const { row, text } of rows) {
        const hit = terms.every((term) => text.includes(term));
        row.hidden = !hit;
        // The first row shown in a group has no line above it.
        if (hit && shown === 0) row.setAttribute('data-first', '');
        else row.removeAttribute('data-first');
        if (hit) shown += 1;
      }
      section.hidden = shown === 0;
      if (shown) any = true;
    }
    none.hidden = any;
  };
  search.addEventListener('input', filter);
  filter();

  card.append(close, title, field, list);
  backdrop.append(card);
  root.append(backdrop);
  search.focus?.();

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
    // No editor keys while the dialog is open.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (search.value) {
        search.value = '';
        filter();
      } else done();
    } else if (event.key === 'Tab') {
      // The close button and the search are the only controls: Tab goes between them.
      event.preventDefault();
      const active = scope.activeElement;
      (active === search ? close : search).focus?.();
    }
  });
  return done;
}
