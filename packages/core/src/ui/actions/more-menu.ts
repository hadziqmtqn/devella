// The More (⋯) menu at the end of the actions bar (the prototype's `.menu-pop`): each item an icon
// and its label. On a narrow screen Add page and Export come first, over a rule (the actions bar
// keeps only ⋯ there); then Keyboard shortcuts and Clear all elements. It opens under its button;
// arrows move between the items shown, Esc or a press outside closes it and focus goes back to the
// button.

import type { Translate } from '../../i18n';
import { type IconName, icon } from '../toolbar/icons';

export interface MoreItem {
  id: string;
  label: string;
  icon: IconName;
  /** Shown only on a narrow screen (the actions bar's `data-size='mobile'`). */
  mobile?: boolean;
  run(): void;
}

export class MoreMenu {
  readonly #button: HTMLButtonElement;
  readonly #pop: HTMLElement;
  readonly #items: HTMLButtonElement[] = [];
  /** The items and rule shown only on a narrow screen. */
  readonly #mobile: HTMLElement[] = [];
  readonly #win: Window | null;
  #open = false;

  constructor(button: HTMLButtonElement, items: readonly MoreItem[], t: Translate) {
    const doc = button.ownerDocument;
    this.#button = button;
    this.#win = doc.defaultView;
    const pop = doc.createElement('div');
    pop.className = 'devella-more';
    pop.setAttribute('role', 'menu');
    pop.setAttribute('aria-label', t('actions.more'));
    pop.hidden = true;
    pop.tabIndex = -1;
    for (const [i, item] of items.entries()) {
      // A rule after the narrow-screen items.
      if (!item.mobile && items[i - 1]?.mobile) {
        const rule = doc.createElement('hr');
        rule.setAttribute('role', 'separator');
        this.#mobile.push(rule);
        pop.append(rule);
      }
      const b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.setAttribute('data-more', item.id);
      b.tabIndex = -1;
      if (item.mobile) this.#mobile.push(b);
      const label = doc.createElement('span');
      label.textContent = item.label;
      b.append(icon(doc, item.icon), label);
      b.addEventListener('click', () => {
        this.close(false);
        item.run();
      });
      this.#items.push(b);
      pop.append(b);
    }
    this.#pop = pop;
    this.setMobile(false);
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    // A click from the keyboard (Enter, Space: `detail` 0) puts focus on the first item.
    button.addEventListener('click', (event: MouseEvent) =>
      this.#open ? this.close(false) : this.open(event.detail === 0 ? 0 : -1),
    );
    button.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      event.stopPropagation();
      this.open(event.key === 'ArrowUp' ? this.#shown().length - 1 : 0);
    });
    pop.addEventListener('keydown', (event: KeyboardEvent) => this.#key(event));
  }

  /** The popover, to place after the button. */
  get element(): HTMLElement {
    return this.#pop;
  }

  /** Shows the narrow-screen items (true) or hides them. */
  setMobile(mobile: boolean): void {
    for (const el of this.#mobile) el.hidden = !mobile;
  }

  get isOpen(): boolean {
    return this.#open;
  }

  /** Opens the menu with focus on item `focus` (none for -1). */
  open(focus = 0): void {
    if (!this.#open) {
      this.#open = true;
      this.#pop.hidden = false;
      this.#button.setAttribute('aria-expanded', 'true');
      this.#win?.addEventListener('pointerdown', this.#outside, true);
    }
    if (focus >= 0) this.#shown()[focus]?.focus?.();
    else this.#pop.focus?.();
  }

  close(refocus: boolean): void {
    if (!this.#open) return;
    this.#open = false;
    this.#pop.hidden = true;
    this.#button.setAttribute('aria-expanded', 'false');
    this.#win?.removeEventListener('pointerdown', this.#outside, true);
    if (refocus) this.#button.focus?.();
  }

  destroy(): void {
    this.close(false);
    this.#pop.remove();
  }

  readonly #outside = (event: PointerEvent) => {
    const path = event.composedPath?.() ?? [];
    if (path.includes(this.#pop) || path.includes(this.#button)) return;
    this.close(false);
  };

  // The items shown now.
  #shown(): HTMLButtonElement[] {
    return this.#items.filter((b) => !b.hidden);
  }

  #key(event: KeyboardEvent): void {
    event.stopPropagation();
    // From the menu itself (opened by mouse), Down goes to the first item.
    const items = this.#shown();
    const at = items.indexOf(event.target as HTMLButtonElement);
    const n = items.length;
    const go = (index: number) => items[(index + n) % n]?.focus?.();
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at < 0 ? n - 1 : at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(n - 1);
    else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      this.close(event.key === 'Escape');
      return;
    } else return;
    event.preventDefault();
  }
}
