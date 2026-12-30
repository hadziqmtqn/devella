// Holds the keyboard focus while the panel's rows are drawn again: a choice draws new buttons, and
// without this the focus would be gone with the old one.

const CONTROLS = 'button, input';
/** Edit mode of the favourites: the ones to remove, and the + under them (palette/view.ts). */
const REMOVE = '.devella-sp-fav';
const ADD = '.devella-fav-add input';
/** Fields to type in. What the document has is their `defaultValue`. */
const TYPED = 'input[type="number"], input[type="url"]';

/** Room for the focus ring around a control that is scrolled into view, in px. */
const RING = 4;

// A control's id is unique in its row only: Show all colors is in every colour row. The + of the
// favourites has it on its label.
const idOf = (control: Element) => control.closest('[data-id]')?.getAttribute('data-id');
const controlsOf = (row: Element, kind = CONTROLS) => [...row.querySelectorAll<HTMLElement>(kind)];

/** The focus of a control in rows that are about to be drawn again. */
export interface HeldFocus {
  /**
   * Where the focus goes in the rows drawn now: the same control, or the one now in its place in
   * the row (Ungroup for Group). For a removed favourite that is the next one to remove, and + after
   * the last (the arrow, once the row is folded): any other swatch would recolour the blocks. Null
   * when the row is gone.
   */
  find(): HTMLElement | null;
  /**
   * Focuses `control`. For the keyboard it stays in view if the last one was, also when rows came
   * in above it. Nothing else scrolls to it: with the mouse the user may have moved on from a
   * slider that still has the focus. Scroll the rows before this, not after: Safari then goes back
   * to a focused field, and takes the page along. While the rows are about the `same` blocks, a
   * field keeps what was being typed in it.
   */
  give(control: HTMLElement, same: boolean): void;
}

/** Notes which control in `body` has the focus; null when none has. */
export function holdFocus(body: HTMLElement): HeldFocus | null {
  // Asked of the shadow root: outside it, the document only knows the editor's element.
  const root = body.getRootNode?.() as Document | ShadowRoot | undefined;
  const focused = root?.activeElement;
  // Firefox can focus `body` itself, as something to scroll: it stays.
  if (!focused || focused === body || !body.contains(focused)) return null;
  const row = focused.closest('[data-row]');
  const rowId = row?.getAttribute('data-row');
  const id = idOf(focused);
  const kind = focused.matches(REMOVE) ? REMOVE : CONTROLS;
  const place = row ? controlsOf(row, kind).indexOf(focused as HTMLElement) : -1;
  const typed = takeTyped(focused);
  const seen = focused.matches(':focus-visible') && outOfView(body, focused) === 0;
  return {
    find() {
      const rows = [...body.querySelectorAll('[data-row]')];
      const again = rows.find((r) => r.getAttribute('data-row') === rowId);
      if (!again) return null;
      const all = controlsOf(again);
      const others = controlsOf(again, kind);
      return (
        all.find((c) => idOf(c) === id) ??
        others[Math.min(place, others.length - 1)] ??
        again.querySelector<HTMLElement>(ADD) ??
        all.at(-1) ??
        null
      );
    },
    give(control, same) {
      const off = seen ? outOfView(body, control) : 0;
      if (off !== 0) body.scrollTop += off + Math.sign(off) * RING;
      keepFocusable(control);
      control.focus({ preventScroll: true });
      if (!control.matches(TYPED)) return;
      const field = control as HTMLInputElement;
      if (same && typed !== null && idOf(field) === id) keepTyped(field, typed);
      // As after Tab into it: typing replaces what is there.
      else field.select();
    },
  };
}

// What was typed in `field` and not applied yet, or null. The field is about to go: it must not
// apply half a number on its way out.
function takeTyped(field: Element): string | null {
  if (!field.matches(TYPED)) return null;
  const input = field as HTMLInputElement;
  if (input.value === input.defaultValue) return null;
  const typed = input.value;
  input.defaultValue = typed;
  return typed;
}

// Puts `typed` in the new `field`. The browser tells of a change only when the user typed in this
// very field, so leaving it has to.
function keepTyped(field: HTMLInputElement, typed: string): void {
  field.value = typed;
  field.addEventListener('blur', () => {
    if (field.value !== field.defaultValue) field.dispatchEvent(new Event('change'));
  });
}

// How far `body` has to scroll to show all of `control`, in px: up is negative, 0 is in view. Less
// than 1 px is rounding.
function outOfView(body: HTMLElement, control: Element): number {
  const view = body.getBoundingClientRect();
  const box = control.getBoundingClientRect();
  const above = view.top - box.top;
  if (above >= 1) return -above;
  const below = box.bottom - view.bottom;
  return below >= 1 ? below : 0;
}

// A disabled button can't have the focus. One that turned off under it (Move row up, now at the
// top) says so to assistive technology instead, and does nothing (`isOff`).
function keepFocusable(control: HTMLElement): void {
  const button = control as HTMLButtonElement;
  if (!button.disabled) return;
  button.disabled = false;
  button.setAttribute('aria-disabled', 'true');
}

/** Whether `button` is off but still has the focus. */
export const isOff = (button: HTMLElement): boolean =>
  button.getAttribute('aria-disabled') === 'true';

/**
 * Whether `event` is Enter held down on a button. The browser presses the button again and again
 * then, and with the focus kept that would be the next favourite, or Ungroup after Group. − and +
 * of a size are the ones to hold.
 */
export function isHeldEnter(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' || !event.repeat) return false;
  const button = (event.target as Element | null)?.closest?.('button');
  return !!button && !button.matches('.devella-px-step');
}
