// Holds the keyboard focus while controls are drawn again (the settings panel's rows, the bubble,
// the tool strip): a choice draws new buttons, and without this the focus would be gone with the
// old one. What is drawn is in rows, each with a `data-row` of its own.

import { goOnTyping, TYPED, takeTyping } from './typing';

const CONTROLS = 'button, input';
/**
 * Edit mode of the favourites: the ones to remove, and the + with them (settings-panel/palette/view.ts,
 * bubble/favorites.ts).
 */
const REMOVE = '.devella-sp-fav, [data-editing] > .devella-fav';
const ADD = '.devella-fav-add input';

/** Room for the focus ring around a control that is scrolled into view, in px. */
const RING = 4;

// A control's id is unique in its row only: Show all colors is in every colour row. The + of the
// favourites has it on its label.
const idOf = (control: Element) => control.closest('[data-id]')?.getAttribute('data-id');
const controlsOf = (row: Element, kind = CONTROLS) => [...row.querySelectorAll<HTMLElement>(kind)];

/** The focus of a control in rows that are about to be drawn again. */
export interface HeldFocus {
  /** The control that had it, and its row's `data-row`. */
  readonly control: Element;
  readonly row: string;
  /**
   * Where the focus goes in the rows drawn now: the same control, or the one now in its place in
   * the row (Ungroup for Group). For a removed favourite that is the next one to remove, and + after
   * the last (the arrow, once the row is folded): any other swatch would recolour the blocks. Null
   * when the row is gone, and without `inPlace` also when only the control is.
   */
  find(inPlace?: boolean): HTMLElement | null;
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
  const rowId = row?.getAttribute('data-row') ?? '';
  const id = idOf(focused);
  const kind = focused.matches(REMOVE) ? REMOVE : CONTROLS;
  const place = row ? controlsOf(row, kind).indexOf(focused as HTMLElement) : -1;
  const typing = focused.matches(TYPED) ? takeTyping(focused as HTMLInputElement) : null;
  const seen = focused.matches(':focus-visible') && outOfView(body, focused) === 0;
  return {
    control: focused,
    row: rowId,
    find(inPlace = true) {
      const rows = [...body.querySelectorAll('[data-row]')];
      const again = rows.find((r) => r.getAttribute('data-row') === rowId);
      if (!again) return null;
      const all = controlsOf(again);
      const same = all.find((c) => idOf(c) === id);
      if (same || !inPlace) return same ?? null;
      const others = controlsOf(again, kind);
      return (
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
      if (same && typing && idOf(field) === id) goOnTyping(field, typing);
      // The focus is new to it, as after Tab into it: typing replaces what is there.
      else field.select();
    },
  };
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
 * Whether `event` is Enter held down, which means nothing more. The browser presses a focused button
 * again and again then, and with the focus kept that would be the next favourite, or Ungroup after
 * Group; and a field that just opened would close. − and + of a size are the ones to hold.
 */
export function isHeldEnter(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' || !event.repeat) return false;
  return !(event.target as Element | null)?.closest?.('.devella-px-step');
}
