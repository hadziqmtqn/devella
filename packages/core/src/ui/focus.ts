// Where the keyboard focus is, for parts of the UI that hide: a focused button that hides drops the
// focus out of the editor, and the editor's keys with it.

/** Whether the focus is on `el` or in it. */
export const hasFocus = (el: HTMLElement): boolean =>
  typeof el.matches === 'function' && el.matches(':focus-within');
