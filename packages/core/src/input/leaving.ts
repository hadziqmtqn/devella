// Tells when the user may be turning from the canvas to the page around it: a press outside it, a
// shortcut (the host may have its own), or focus moving out. The host can answer by showing another
// document or by taking the canvas away, so an edit still waiting is sent first (store/settled.ts):
// sent later, it could end up in the document that is shown by then.

/** Calls `leaving` each time. Returns a function that stops. */
export function onLeaving(container: HTMLElement, leaving: () => void): () => void {
  const win = container.ownerDocument.defaultView;
  const press = (event: PointerEvent) => {
    if (!event.composedPath().includes(container)) leaving();
  };
  // Not the repeats of a key held down: undoing step after step stays one burst.
  const key = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey || event.altKey) && !event.repeat) leaving();
  };
  // A microtask later, when the text edit that ends with the focus has stored its text.
  const blur = (event: FocusEvent) => {
    if (!container.contains(event.relatedTarget as Node | null)) queueMicrotask(leaving);
  };
  win?.addEventListener('pointerdown', press, true);
  win?.addEventListener('keydown', key, true);
  container.addEventListener('focusout', blur);
  return () => {
    win?.removeEventListener('pointerdown', press, true);
    win?.removeEventListener('keydown', key, true);
    container.removeEventListener('focusout', blur);
  };
}
