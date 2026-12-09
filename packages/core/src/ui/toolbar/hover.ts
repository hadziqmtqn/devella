// Opening toolbar menus on hover: resting a mouse on Pen▾, Shape▾ or Insert+ opens its menu,
// and it closes again once the mouse has left both the button and the menu. A short delay before
// opening keeps a mouse sweeping across the toolbar from flashing menus open (moving from one
// hover-opened menu's button to another's switches at once); a short grace period before closing
// leaves time to cross the gap into the menu. Only a mouse hovers: touch
// and pen keep tap-to-open. A menu opened by a click or from the keyboard is left alone. A press
// on the button is the user acting on it (a group's click picks its tool), so it cancels a hover
// that hasn't opened yet; the button opens on hover again once the mouse has left it.

/** How long the mouse rests on a button before its menu opens, ms. */
export const HOVER_OPEN_MS = 120;
/** How long a hover-opened menu stays after the mouse leaves it and its button, ms. */
export const HOVER_CLOSE_MS = 260;

/** One button whose menu opens on hover. */
export interface HoverTarget {
  /** Opens the button's menu (closing any other) and returns its element. */
  open(): HTMLElement | null;
  /** Closes the menu if it is still the one this hover opened. */
  close(): void;
  /** Whether the menu this hover opened is still open, and still on hover (not pinned). */
  isHoverOpen(): boolean;
}

const isMouse = (event: PointerEvent) => event.pointerType === 'mouse';

/** Hover timing for a toolbar's menu buttons. One menu is open at a time. */
export class HoverMenus {
  #openTimer: ReturnType<typeof setTimeout> | undefined;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;
  #current: HoverTarget | null = null;
  readonly #offs: (() => void)[] = [];

  /** Opens `button`'s menu on hover. */
  watch(button: HTMLElement, target: HoverTarget): void {
    // Set by a press on the button; cleared when the mouse leaves it.
    let pressed = false;
    const enter = (event: PointerEvent) => {
      if (!isMouse(event)) return;
      pressed = false;
      this.#cancelClose();
      if (this.#current === target && target.isHoverOpen()) return;
      this.#cancelOpen();
      const switching = this.#current?.isHoverOpen() ?? false;
      this.#openTimer = setTimeout(
        () => {
          if (!pressed) this.#open(target);
        },
        switching ? 0 : HOVER_OPEN_MS,
      );
    };
    const down = (event: PointerEvent) => {
      if (!isMouse(event)) return;
      pressed = true;
      this.#cancelOpen();
    };
    const leave = (event: PointerEvent) => {
      if (!isMouse(event)) return;
      pressed = false;
      this.#cancelOpen();
      if (this.#current === target) this.#scheduleClose();
    };
    button.addEventListener('pointerenter', enter);
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerleave', leave);
    this.#offs.push(() => {
      button.removeEventListener('pointerenter', enter);
      button.removeEventListener('pointerdown', down);
      button.removeEventListener('pointerleave', leave);
    });
  }

  /** Stops timers and listeners. */
  destroy(): void {
    this.#cancelOpen();
    this.#cancelClose();
    for (const off of this.#offs.splice(0)) off();
  }

  #open(target: HoverTarget): void {
    this.#openTimer = undefined;
    const menu = target.open();
    if (!menu) return;
    this.#current = target;
    // Over the menu it stays; leaving it starts the grace period.
    menu.addEventListener('pointerenter', (event) => {
      if (isMouse(event)) this.#cancelClose();
    });
    menu.addEventListener('pointerleave', (event) => {
      if (isMouse(event) && this.#current === target) this.#scheduleClose();
    });
  }

  #scheduleClose(): void {
    this.#cancelClose();
    const target = this.#current;
    this.#closeTimer = setTimeout(() => {
      this.#closeTimer = undefined;
      if (target && this.#current === target && target.isHoverOpen()) target.close();
      this.#current = null;
    }, HOVER_CLOSE_MS);
  }

  #cancelOpen(): void {
    if (this.#openTimer !== undefined) clearTimeout(this.#openTimer);
    this.#openTimer = undefined;
  }

  #cancelClose(): void {
    if (this.#closeTimer !== undefined) clearTimeout(this.#closeTimer);
    this.#closeTimer = undefined;
  }
}
