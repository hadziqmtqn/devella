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

const isIn = (el: Element | null, selector: string): boolean =>
  typeof el?.closest === 'function' && el.closest(selector) !== null;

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
  return isIn(targetOf(event), CONTROLS);
}

/** Tells a control the keyboard moved to from one that was only pressed. */
export class ControlKeys {
  // A press since the last key: it decides where the next key goes.
  #pressed = false;
  // What had the focus at the first key after a press, until a key goes somewhere else.
  #byPress: Element | null = null;

  /**
   * Follows the presses and keys in `win`, ahead of every other listener on the page. Returns a
   * function that stops.
   */
  watch(win: Window): () => void {
    const press = () => {
      this.#pressed = true;
    };
    const key = (event: KeyboardEvent) => {
      const target = targetOf(event);
      if (this.#pressed) this.#byPress = target;
      else if (target !== this.#byPress) this.#byPress = null;
      this.#pressed = false;
      // Tab moves the focus on, maybe out of the page, where its next keys are not heard: whatever
      // has it from here got it from the keyboard, this control again too.
      if (event.key === 'Tab' && !hasModifier(event)) this.#byPress = null;
    };
    win.addEventListener('pointerdown', press, true);
    win.addEventListener('keydown', key, true);
    return () => {
      win.removeEventListener('pointerdown', press, true);
      win.removeEventListener('keydown', key, true);
    };
  }

  /** Whether what `event` went to has the focus only because it was pressed. */
  fromPress(event: KeyboardEvent): boolean {
    return this.#byPress !== null && targetOf(event) === this.#byPress;
  }

  /** Whether `event`, Enter or Space, presses the control it went to: it is not the canvas's. */
  takes(event: KeyboardEvent): boolean {
    if (this.fromPress(event)) return false;
    // Space does not press a link in any browser.
    return isIn(targetOf(event), event.key === ' ' ? BUTTONS : CONTROLS);
  }
}
