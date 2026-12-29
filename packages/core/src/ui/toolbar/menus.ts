// The toolbar's menus, of which one is open at a time (menu.ts): a press on a menu's button, the
// keyboard, or a mouse resting on the button (hover.ts) opens it. A menu the mouse opened closes when
// the mouse leaves, until a click on its button keeps it open. The open menu goes along when the
// toolbar moves.

import { HoverMenus } from './hover';
import { ToolMenu, type ToolMenuOptions } from './menu';

/** What a menu shows. */
export type MenuContents = Pick<ToolMenuOptions, 'label' | 'items' | 'layout'>;

export interface ToolbarMenusOptions {
  /** The built-in UI's layer. */
  root: HTMLElement;
  /** The toolbar. */
  bar: HTMLElement;
  /** What menu `id` shows now, or null when there is no such menu. */
  contents(id: string): MenuContents | null;
  /** A menu opened or closed. */
  changed(open: boolean): void;
}

export class ToolbarMenus {
  readonly #options: ToolbarMenusOptions;
  readonly #hover = new HoverMenus();
  /** The open menu; `hover` while it was opened by resting the mouse and not clicked since. */
  #current: { id: string; menu: ToolMenu; hover: boolean } | null = null;

  constructor(options: ToolbarMenusOptions) {
    this.#options = options;
  }

  /** The id of the open menu. */
  get openId(): string | null {
    return this.#current?.id ?? null;
  }

  /** Opens menu `id` when the mouse rests on `button`. */
  watch(id: string, button: HTMLButtonElement): void {
    this.#hover.watch(button, {
      open: () => {
        if (this.#current?.id === id) return null; // already open, by a click or the keyboard
        return this.#open(id, button, false, true)?.element ?? null;
      },
      close: () => {
        if (this.#current?.id === id && this.#current.hover) this.close();
      },
      isHoverOpen: () =>
        this.#current?.id === id && this.#current.hover && this.#current.menu.isOpen,
    });
  }

  /** Opens menu `id` under `anchor`, or closes it when it is open. */
  toggle(id: string, anchor: HTMLButtonElement, fromKeyboard: boolean): void {
    const open = this.openId;
    this.close();
    if (open !== id) this.#open(id, anchor, fromKeyboard);
  }

  /**
   * A click on the button of a menu the mouse opened keeps it open (it no longer closes when the
   * mouse leaves). True when that happened, so the click does nothing else.
   */
  pin(id: string): boolean {
    if (this.#current?.id !== id || !this.#current.hover) return false;
    this.#current.hover = false;
    return true;
  }

  /** The toolbar has moved: the open menu goes along with its button. */
  follow(): void {
    this.#current?.menu.place();
  }

  close(): void {
    this.#current?.menu.close(false);
  }

  destroy(): void {
    this.#hover.destroy();
    this.close();
  }

  // Opens menu `id` under `anchor`, closing any other. Returns it, or null if there is none.
  #open(
    id: string,
    anchor: HTMLButtonElement,
    fromKeyboard: boolean,
    hover = false,
  ): ToolMenu | null {
    if (this.openId !== id) this.close();
    const contents = this.#options.contents(id);
    if (!contents) return null;
    const menu = new ToolMenu({
      ...contents,
      anchor,
      edge: this.#options.bar,
      root: this.#options.root,
      closed: () => {
        anchor.setAttribute('aria-expanded', 'false');
        if (this.#current?.menu === menu) {
          this.#current = null;
          this.#options.changed(false);
        }
      },
    });
    anchor.setAttribute('aria-expanded', 'true');
    this.#current = { id, menu, hover };
    this.#options.changed(true);
    // The keyboard moves into the menu; a pointer leaves focus where it is.
    if (fromKeyboard) menu.focus();
    return menu;
  }
}
