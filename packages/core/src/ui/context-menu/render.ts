// Draws one menu level: a role="menu" list of items (menuitem, menuitemcheckbox or menuitemradio)
// and separators, with icons, ticks, colour swatches, shortcuts and › for submenus.

import type { Translate } from '../../i18n';
import { bubbleIcon } from '../bubble/icons';
import { isItem, type MenuEntry, type MenuItem } from './model';
import { ariaShortcut, formatShortcut } from './shortcuts';

export interface RenderedMenu {
  el: HTMLElement;
  /** Each entry's element, separators included, in order. */
  rows: HTMLElement[];
}

let menus = 0;

/** A menu element for `entries`; `label` names it for assistive technology. */
export function renderMenu(
  doc: Document,
  entries: readonly MenuEntry[],
  options: { t: Translate; mac: boolean; label?: string; labelledBy?: string },
): RenderedMenu {
  const el = doc.createElement('div');
  el.className = 'devella-ctx';
  el.setAttribute('role', 'menu');
  el.setAttribute('tabindex', '-1');
  if (options.labelledBy) el.setAttribute('aria-labelledby', options.labelledBy);
  else if (options.label) el.setAttribute('aria-label', options.label);
  const id = `devella-ctx-${++menus}`;
  const rows = entries.map((entry, i) => {
    const row = isItem(entry) ? renderItem(doc, entry, options) : separator(doc);
    if (isItem(entry)) row.setAttribute('id', `${id}-${i}`);
    el.append(row);
    return row;
  });
  return { el, rows };
}

function renderItem(doc: Document, item: MenuItem, options: { t: Translate; mac: boolean }) {
  const row = doc.createElement('div');
  row.className = 'devella-ctx-item';
  row.setAttribute('tabindex', '-1');
  row.setAttribute('data-item', item.id);
  row.setAttribute(
    'role',
    item.check === 'checkbox'
      ? 'menuitemcheckbox'
      : item.check === 'radio'
        ? 'menuitemradio'
        : 'menuitem',
  );
  if (item.check) row.setAttribute('aria-checked', item.checked ? 'true' : 'false');
  if (item.disabled) row.setAttribute('aria-disabled', 'true');
  if (item.danger) row.setAttribute('data-danger', '');
  if (item.submenu) {
    row.setAttribute('aria-haspopup', 'menu');
    row.setAttribute('aria-expanded', 'false');
  }

  // The icon takes the tick's slot, so labels line up whether an item has an icon, a tick or
  // neither. A choice (tick or swatch) never shows one.
  const mark = doc.createElement('span');
  mark.setAttribute('aria-hidden', 'true');
  if (item.icon && !item.check && !item.swatch) {
    mark.className = 'devella-ctx-icon';
    mark.append(bubbleIcon(doc, item.icon));
  } else {
    mark.className = 'devella-ctx-check';
    mark.textContent = '✓';
  }
  row.append(mark);
  if (item.swatch) {
    const swatch = doc.createElement('span');
    swatch.className = 'devella-ctx-swatch';
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.background = item.swatch;
    row.append(swatch);
  }
  const label = doc.createElement('span');
  label.className = 'devella-ctx-label';
  label.textContent = item.label;
  row.append(label);
  if (item.shortcut) {
    const key = doc.createElement('span');
    key.className = 'devella-ctx-key';
    key.setAttribute('aria-hidden', 'true');
    key.textContent = formatShortcut(item.shortcut, options.mac, options.t);
    row.append(key);
    row.setAttribute('aria-keyshortcuts', ariaShortcut(item.shortcut, options.mac));
  }
  if (item.submenu) {
    const sub = doc.createElement('span');
    sub.className = 'devella-ctx-sub';
    sub.setAttribute('aria-hidden', 'true');
    sub.textContent = '›';
    row.append(sub);
  }
  return row;
}

function separator(doc: Document): HTMLElement {
  const row = doc.createElement('div');
  row.className = 'devella-ctx-sep';
  row.setAttribute('role', 'separator');
  return row;
}
