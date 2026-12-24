// The export dialog's elements, from the prototype: a heading, the preview at the left (with a
// page count badge), the option rows at the right (Scope, Format, Quality, Background) and the
// info line, then Copy as image, Cancel and Export. Rows are radio groups of segment buttons:
// arrow keys move the choice, as in any radio group. Drawing only; dialog.ts does the rest.

import type { Translate } from '../../i18n';
import { icon } from '../toolbar/icons';

export interface Segments {
  row: HTMLElement;
  /** Marks `value` chosen and the others not. */
  show(value: string): void;
  /** Turns the button for `value` off (not available) or on. */
  enable(value: string, on: boolean): void;
}

export interface DialogParts {
  backdrop: HTMLElement;
  dialog: HTMLElement;
  preview: HTMLImageElement;
  badge: HTMLElement;
  info: HTMLElement;
  status: HTMLElement;
  scope: Segments;
  format: Segments;
  scale: Segments;
  background: Segments;
  copy: HTMLButtonElement;
  cancel: HTMLButtonElement;
  go: HTMLButtonElement;
  close: HTMLButtonElement;
}

let dialogs = 0;

/**
 * Builds the dialog (hidden). `choose(row, value)` is called when a segment is picked by click or
 * arrow key.
 */
export function buildDialog(
  doc: Document,
  t: Translate,
  rows: { name: string; label: string; options: { value: string; label: string }[] }[],
  choose: (row: string, value: string) => void,
): DialogParts {
  dialogs += 1;
  const id = `devella-export-${dialogs}`;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (className: string, text: string) => {
    const b = el('button', className, text);
    b.type = 'button';
    // Safari gives a clicked button the focus only when it has a tabindex of its own. Without the
    // focus in the dialog, its keys stop working.
    b.tabIndex = 0;
    return b;
  };

  const backdrop = el('div', 'devella-export-backdrop');
  backdrop.hidden = true;
  const dialog = el('div', 'devella-export');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  backdrop.append(dialog);

  const head = el('div', 'devella-export-head');
  const title = el('h2', '', t('export.title'));
  title.id = `${id}-title`;
  const close = button('devella-export-close', '');
  close.setAttribute('aria-label', t('export.close'));
  close.setAttribute('data-tip', t('export.close'));
  close.append(icon(doc, 'close'));
  head.append(title, close);

  const body = el('div', 'devella-export-body');
  const frame = el('div', 'devella-export-preview');
  const preview = el('img');
  preview.alt = t('export.preview');
  const badge = el('span', 'devella-export-badge');
  badge.hidden = true;
  frame.append(preview, badge);
  const options = el('div', 'devella-export-options');
  const segments = new Map<string, Segments>();
  for (const row of rows) {
    const section = el('div', 'devella-export-row');
    section.setAttribute('data-row', row.name);
    const label = el('div', 'devella-export-label', row.label);
    label.id = `${id}-${row.name}`;
    const group = el('div', 'devella-export-seg');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-labelledby', label.id);
    const buttons = row.options.map(({ value, label: text }) => {
      const b = button('', text);
      b.setAttribute('role', 'radio');
      b.setAttribute('data-value', value);
      b.addEventListener('click', () => choose(row.name, value));
      return b;
    });
    group.append(...buttons);
    group.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const live = buttons.filter((b) => !b.disabled);
      const at = live.findIndex((b) => b.getAttribute('aria-checked') === 'true');
      const next = live[(at + step + live.length) % live.length];
      if (!next) return;
      choose(row.name, next.getAttribute('data-value') as string);
      next.focus();
    });
    section.append(label, group);
    options.append(section);
    segments.set(row.name, {
      row: section,
      show(value) {
        for (const b of buttons) {
          const on = b.getAttribute('data-value') === value;
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
        }
      },
      enable(value, on) {
        const b = buttons.find((x) => x.getAttribute('data-value') === value);
        if (b) b.disabled = !on;
      },
    });
  }
  const info = el('p', 'devella-export-info');
  const status = el('p', 'devella-export-status');
  status.setAttribute('role', 'status');
  options.append(info, status);
  body.append(frame, options);

  const actions = el('div', 'devella-export-actions');
  const copy = button('devella-export-copy', t('export.copy'));
  const spacer = el('span', 'devella-export-spacer');
  const cancel = button('devella-export-cancel', t('export.cancel'));
  const go = button('devella-export-go', t('export.go'));
  actions.append(copy, spacer, cancel, go);
  dialog.append(head, body, actions);

  const seg = (name: string) => segments.get(name) as Segments;
  return {
    backdrop,
    dialog,
    preview,
    badge,
    info,
    status,
    scope: seg('scope'),
    format: seg('format'),
    scale: seg('scale'),
    background: seg('background'),
    copy,
    cancel,
    go,
    close,
  };
}
