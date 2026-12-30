// What a key was pressed on: a text field, where keys type, or a button or link, which Enter and
// Space press. A control the keyboard moved to gets them, whatever is selected and wherever the
// pointer is. One that has the focus only because it was pressed with the mouse or a finger leaves
// them to the canvas: after a click on Zoom in, Space + drag still pans and Enter still types in
// the selected note, as after picking a tool, where the toolbar hands the focus back.

const BUTTONS = 'button, summary, [role="button"], [role="menuitem"], [role="tab"]';
const CONTROLS = `a[href], ${BUTTONS}`;

/** The element an event went to, inside a shadow root too. */
export function targetOf(event: Event): Element | null {
  return (event.composedPath?.()[0] ?? event.target) as Element | null;
}

const closest = (el: Element | null, selector: string): Element | null =>
  typeof el?.closest === 'function' ? el.closest(selector) : null;

const hasFocus = (el: Element): boolean =>
  (el.getRootNode?.() as Document | ShadowRoot | undefined)?.activeElement === el;

/** Whether Ctrl, Cmd or Alt is down: a shortcut, not the key itself. */
export const hasModifier = (event: KeyboardEvent): boolean =>
  event.ctrlKey || event.metaKey || event.altKey;

/** Whether a key event's target is a text field, where keys type instead of acting. */
export function isEditable(target: EventTarget | undefined | null): boolean {
  const el = target as HTMLElement | undefined;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName);
}

/** Whether the key went to a button, link or the like rather than the canvas. */
export function onControl(event: Event): boolean {
  return closest(targetOf(event), CONTROLS) !== null;
}

// Keys that move the focus inside a menu, a row of tabs or a grid.
const MOVES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/** Tells whether Enter and Space are a focused control's or the canvas's. */
export class ControlKeys {
  // The controls pressed with the mouse or a finger, until the keyboard moves to them. The UI can
  // hand the focus back to one of them, as the More menu does on Esc: it is still the mouse's.
  #pressed = new WeakSet<Element>();
  // The key that came last, and what it went to.
  #key: Event | null = null;
  #target: Element | null = null;
  // Whether the last thing that happened was a press on one of those keys.
  #moves = false;

  /**
   * Follows presses and keys, for the editor in `container` and the page around it. Returns a
   * function that stops.
   */
  watch(container: HTMLElement): () => void {
    const press = (event: PointerEvent) => {
      this.#moves = false;
      const control = closest(targetOf(event), CONTROLS);
      // The right and the middle button press nothing: they only count when they move the focus.
      if (control && (event.button === 0 || !hasFocus(control))) this.#pressed.add(control);
    };
    const key = (event: KeyboardEvent) => {
      this.#key = event;
      this.#target = targetOf(event);
      this.#moves = MOVES.has(event.key);
      // Whatever has the focus after Tab got it from the keyboard, also when Tab left the page and
      // came back from where its keys are not heard. Safari on a Mac goes to buttons with Option +
      // Tab; where Alt + Tab switches windows, the page does not hear the Tab.
      if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey) this.#pressed = new WeakSet();
    };
    const focus = (event: FocusEvent) => {
      const control = closest(targetOf(event), CONTROLS);
      if (control && this.#moves) this.#pressed.delete(control);
    };
    // The window gives the focus back to what had it: no key moved it there.
    const blur = () => {
      this.#moves = false;
    };
    // The window hears of the whole page, but does not get to see the editor's own buttons when the
    // editor is in a closed shadow root; the container does, and comes after it.
    const win = container.ownerDocument.defaultView;
    const heard = [win, container];
    win?.addEventListener('blur', blur);
    for (const target of heard) {
      target?.addEventListener('pointerdown', press as EventListener, true);
      target?.addEventListener('keydown', key as EventListener, true);
      target?.addEventListener('focusin', focus as EventListener, true);
    }
    return () => {
      win?.removeEventListener('blur', blur);
      for (const target of heard) {
        target?.removeEventListener('pointerdown', press as EventListener, true);
        target?.removeEventListener('keydown', key as EventListener, true);
        target?.removeEventListener('focusin', focus as EventListener, true);
      }
    };
  }

  /** Whether `event`, Enter or Space, presses the control it went to: it is not the canvas's. */
  takes(event: KeyboardEvent): boolean {
    const target = event === this.#key ? this.#target : targetOf(event);
    // Space does not press a link in any browser.
    const control = closest(target, event.key === ' ' ? BUTTONS : CONTROLS);
    return control !== null && !this.#pressed.has(control);
  }
}
