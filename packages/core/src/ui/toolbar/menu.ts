// The small menu a toolbar button opens, after the prototype: Pen▾ and Shape▾ open a row of tool
// buttons, Insert+ a list with each item's key on the right. It opens centred under its button,
// or over it when the toolbar is at the bottom. Arrows, Home and End move; Enter or Space picks;
// an item's key picks it at once; Esc, Tab, a press outside or picking closes it, and Esc puts
// focus back on the button.

import { isItem, type MenuEntry } from '../context-menu/model';
import { first, last, step } from '../context-menu/navigation';
import { type IconName, icon } from './icons';

export interface ToolMenuItem {
  id: string;
  label: string;
  icon: IconName;
  /** Shown as a chip (in a list) or in the tooltip (in a row); typing it picks the item. */
  key?: string;
  /** The tool the group shows. */
  checked?: boolean;
  /** Not built yet. */
  disabled?: boolean;
  /** Said after a disabled item's label, for example "Coming soon". */
  note?: string;
  run(): void;
}

export interface ToolMenuOptions {
  /** The button that opened it: placed against it, and focused again on Esc. */
  anchor: HTMLElement;
  /** The toolbar: the menu keeps a gap from its edge. */
  edge: HTMLElement;
  /** The built-in UI's layer. */
  root: HTMLElement;
  label: string;
  items: readonly ToolMenuItem[];
  /** `row` of tool buttons (a group) or `list` with labels (Insert). */
  layout: 'row' | 'list';
  /** Above the toolbar (it is at the bottom). */
  up: boolean;
  /** The menu closed, by picking or not. */
  closed(): void;
}

/** Gap between the toolbar and its menu, px. */
const GAP = 8;
/** Room kept from the editor's edges, px. */
const MARGIN = 8;

/** An open toolbar menu. */
export class ToolMenu {
  readonly element: HTMLElement;
  readonly #options: ToolMenuOptions;
  readonly #rows: HTMLElement[] = [];
  readonly #entries: MenuEntry[];
  #active = -1;
  #open = true;
  readonly #offs: (() => void)[] = [];

  constructor(options: ToolMenuOptions) {
    this.#options = options;
    const { root, items, label, layout } = options;
    const doc = root.ownerDocument;
    const menu = doc.createElement('div');
    menu.className = `devella-tool-menu devella-tool-menu-${layout}`;
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', label);
    menu.setAttribute('aria-orientation', layout === 'row' ? 'horizontal' : 'vertical');
    if (options.up) menu.setAttribute('data-up', '');
    this.#entries = items.map((item) => ({
      id: item.id,
      label: item.label,
      disabled: item.disabled,
    }));
    items.forEach((item, index) => {
      const row = this.#row(item, index);
      this.#rows.push(row);
      menu.append(row);
    });
    this.element = menu;
    root.append(menu);
    this.#place();

    const onKey = (event: KeyboardEvent) => this.#key(event);
    menu.addEventListener('keydown', onKey as EventListener);
    // A press anywhere else closes it; on its own button the button's click decides.
    const win = doc.defaultView;
    const onDown = (event: Event) => {
      const path = event.composedPath?.() ?? [];
      if (path.includes(menu) || path.includes(options.anchor)) return;
      this.close(false);
    };
    const onResize = () => this.close(false);
    // Esc closes the menu first, wherever focus is, before it means anything to the editor.
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
    };
    win?.addEventListener('pointerdown', onDown, true);
    win?.addEventListener('resize', onResize);
    win?.addEventListener('keydown', onEscape as EventListener, true);
    this.#offs.push(
      () => win?.removeEventListener('keydown', onEscape as EventListener, true),
      () => menu.removeEventListener('keydown', onKey as EventListener),
      () => win?.removeEventListener('pointerdown', onDown, true),
      () => win?.removeEventListener('resize', onResize),
    );
  }

  get isOpen(): boolean {
    return this.#open;
  }

  /** Puts focus on the ticked item, or the first usable one. */
  focus(): void {
    const checked = this.#options.items.findIndex((item) => item.checked && !item.disabled);
    this.#activate(checked >= 0 ? checked : first(this.#entries));
  }

  /** Closes it; `refocus` puts focus back on its button. */
  close(refocus: boolean): void {
    if (!this.#open) return;
    this.#open = false;
    for (const off of this.#offs.splice(0)) off();
    this.element.remove();
    if (refocus) this.#options.anchor.focus?.({ preventScroll: true });
    this.#options.closed();
  }

  #row(item: ToolMenuItem, index: number): HTMLElement {
    const doc = this.#options.root.ownerDocument;
    const list = this.#options.layout === 'list';
    const row = doc.createElement('button');
    row.type = 'button';
    row.className = list ? 'devella-tool-menu-item' : 'devella-tool';
    row.setAttribute('role', list ? 'menuitem' : 'menuitemradio');
    row.setAttribute('data-item', item.id);
    row.setAttribute('tabindex', '-1');
    const name = item.disabled && item.note ? `${item.label}, ${item.note}` : item.label;
    row.setAttribute('aria-label', name);
    if (!list) {
      row.setAttribute('aria-checked', String(!!item.checked));
      row.setAttribute('data-tip', name);
      if (item.key) row.setAttribute('data-key', item.key);
    }
    if (item.disabled) row.setAttribute('aria-disabled', 'true');
    if (item.key) row.setAttribute('aria-keyshortcuts', item.key);
    row.append(icon(doc, item.icon));
    if (list) {
      const text = doc.createElement('span');
      text.className = 'devella-tool-menu-label';
      text.textContent = item.label;
      row.append(text);
      if (item.disabled && item.note) {
        const note = doc.createElement('span');
        note.className = 'devella-tool-menu-note';
        note.textContent = item.note;
        row.append(note);
      }
      if (item.key) {
        const key = doc.createElement('kbd');
        key.textContent = item.key;
        row.append(key);
      }
    }
    row.addEventListener('click', (event: Event) => {
      event.preventDefault();
      this.#choose(index);
    });
    return row;
  }

  #activate(index: number): void {
    if (index < 0) return;
    this.#active = index;
    this.#rows[index]?.focus?.({ preventScroll: true });
  }

  #choose(index: number): void {
    const item = this.#options.items[index];
    if (!item || item.disabled) return;
    this.close(false);
    item.run();
  }

  #key(event: KeyboardEvent): void {
    // The editor's own shortcuts never see keys typed in the menu.
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    const entries = this.#entries;
    const row = this.#options.layout === 'row';
    const next = row ? 'ArrowRight' : 'ArrowDown';
    const back = row ? 'ArrowLeft' : 'ArrowUp';
    let handled = true;
    if (key === next) this.#activate(step(entries, this.#active, 1));
    else if (key === back) {
      this.#activate(this.#active < 0 ? last(entries) : step(entries, this.#active, -1));
    } else if (key === 'Home' || key === 'PageUp') this.#activate(first(entries));
    else if (key === 'End' || key === 'PageDown') this.#activate(last(entries));
    else if (key === 'Enter' || key === ' ') this.#choose(this.#active);
    else if (key === 'Tab') {
      this.close(true);
      handled = false; // focus moves on from the button as usual
    } else {
      const index = this.#options.items.findIndex(
        (item) => item.key !== undefined && item.key.toLowerCase() === key.toLowerCase(),
      );
      if (index >= 0 && isItem(entries[index])) this.#choose(index);
      else handled = false;
    }
    if (handled) event.preventDefault();
  }

  // Centred on its button, a gap off the toolbar, kept inside the editor.
  #place(): void {
    const { root, anchor, edge, up } = this.#options;
    const menu = this.element;
    const bounds = root.getBoundingClientRect?.();
    const at = anchor.getBoundingClientRect?.();
    const bar = edge.getBoundingClientRect?.();
    if (!bounds || !at || !bar) return;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const centre = at.left - bounds.left + at.width / 2;
    const x = Math.max(MARGIN, Math.min(centre - width / 2, bounds.width - MARGIN - width));
    const y = up ? bar.top - bounds.top - GAP - height : bar.bottom - bounds.top + GAP;
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(Math.max(MARGIN, y))}px`;
  }
}
