// Where the keyboard focus is, for parts of the UI that hide: a focused button that hides drops the
// focus out of the editor, and the editor's keys with it.

/** Whether the focus is on `el` or in it. */
export const hasFocus = (el: HTMLElement): boolean =>
  typeof el.matches === 'function' && el.matches(':focus-within');

/**
 * Whether the user has gone on somewhere else than `el`, such as in a field of the host's page. What
 * `el` is in does not count: a click beside the buttons in `el` puts the focus on the page's body,
 * or on a pane around the editor that can have it.
 */
export function focusIsElsewhere(el: HTMLElement): boolean {
  let active = el.ownerDocument.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (!active || hasFocus(el)) return false;
  // Up through the shadow roots, as shown on the page: the editor can be in a slot of the pane.
  let node: Node | null = el;
  while (node && node !== active) {
    node = (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null;
  }
  return node === null;
}
