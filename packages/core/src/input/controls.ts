// What a key was pressed on: a text field, where keys type, or a button or link, which Enter and
// Space press. A control the keyboard moved to gets them, whatever is selected and wherever the
// pointer is. One that has the focus only because it was pressed with the mouse or a finger leaves
// them to the canvas: after a click on Zoom in, Space + drag still pans and Enter still types in
// the selected note, as after picking a tool, where the toolbar hands the focus back.

const BUTTONS = 'button, summary, [role="button"], [role="menuitem"], [role="tab"]';
const CONTROLS = `a[href], ${BUTTONS}`;

/** The element a key event went to, inside a shadow root too. */
function targetOf(event: Event): EventTarget | null {
  return event.composedPath?.()[0] ?? event.target;
}

function isIn(target: EventTarget | null, selector: string): boolean {
  const el = target as Element | null;
  return typeof el?.closest === 'function' && el.closest(selector) !== null;
}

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
  #byPress: EventTarget | null = null;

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
    };
    win.addEventListener('pointerdown', press, true);
    win.addEventListener('keydown', key, true);
    return () => {
      win.removeEventListener('pointerdown', press, true);
      win.removeEventListener('keydown', key, true);
    };
  }

  /** Whether `event`, Enter or Space, presses the control it went to: it is not the canvas's. */
  takes(event: KeyboardEvent): boolean {
    const target = targetOf(event);
    // Space does not press a link in any browser.
    return target !== this.#byPress && isIn(target, event.key === ' ' ? BUTTONS : CONTROLS);
  }
}
