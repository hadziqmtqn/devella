// Holds the keyboard focus while the panel's rows are drawn again: a choice draws new buttons, and
// without this the focus would be gone with the old one.

const CONTROLS = 'button, input';

// A control's id is unique in its row only: Show all colors is in every colour row. The + of the
// favourites has it on its label.
const idOf = (control: Element) => control.closest('[data-id]')?.getAttribute('data-id');
const controlsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>(CONTROLS)];

/**
 * Notes which control in `body` has the focus, or returns null when none has. The function it
 * returns finds where the focus goes once the rows are drawn again: the same control, or the one
 * now in its place in the row (Ungroup for Group, the next favourite for a removed one). Null when
 * the row is gone.
 */
export function holdFocus(body: HTMLElement): (() => HTMLElement | null) | null {
  // Asked of the shadow root: outside it, the document only knows the editor's element.
  const root = body.getRootNode?.() as Document | ShadowRoot | undefined;
  const focused = root?.activeElement;
  // Firefox can focus `body` itself, as something to scroll: it stays.
  if (!focused || focused === body || !body.contains(focused)) return null;
  const row = focused.closest('[data-row]');
  const rowId = row?.getAttribute('data-row');
  const id = idOf(focused);
  const place = row ? controlsOf(row).indexOf(focused as HTMLElement) : -1;
  return () => {
    const rows = [...body.querySelectorAll('[data-row]')];
    const again = rows.find((r) => r.getAttribute('data-row') === rowId);
    const controls = again ? controlsOf(again) : [];
    const same = controls.find((c) => idOf(c) === id);
    return same ?? controls[Math.min(place, controls.length - 1)] ?? null;
  };
}

/**
 * Focuses `control` without scrolling to it: with the mouse the user may have moved on from a
 * slider that still has the focus. Scroll the rows before this, not after: Safari then goes back to
 * a focused field, and takes the page along.
 */
export function giveFocus(control: HTMLElement): void {
  // A disabled button can't have the focus. One that turned off under it (Move row up, now at the
  // top) says so to assistive technology instead, and does nothing (`isOff`).
  const button = control as HTMLButtonElement;
  if (button.disabled) {
    button.disabled = false;
    button.setAttribute('aria-disabled', 'true');
  }
  control.focus({ preventScroll: true });
  // As after Tab into a field: typing replaces what is there.
  if (control.tagName === 'INPUT') (control as HTMLInputElement).select();
}

/** Whether `button` is off but still has the focus. */
export const isOff = (button: HTMLElement): boolean =>
  button.getAttribute('aria-disabled') === 'true';
