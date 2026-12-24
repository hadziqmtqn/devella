// Tells when the user may be turning from the canvas to the page around it: a press outside it, a
// shortcut (the host may have its own), the browser's Back, or focus moving out. The host can answer
// by showing another document or by taking the canvas away, so an edit still waiting is sent first
// (store/settled.ts): sent later, it could end up in the document that is shown by then.

const MODIFIERS: ReadonlySet<string> = new Set(['Control', 'Meta', 'Alt', 'AltGraph', 'Shift']);
/** What Alt types: AltGr, or Option on a Mac (@, €, ø, an accent). A plain letter or digit is not. */
const TYPED_WITH_ALT = /^([^a-z0-9]|Dead)$/iu;
/** Keys that are a shortcut on their own: Escape closes many a dialog. */
const SHORTCUT_KEY = /^(Escape|F\d+)$/;

/** Whether a key may be a shortcut: one of those, or held with Ctrl, Cmd or Alt and typing nothing. */
function isShortcut({
  key,
  ctrlKey,
  metaKey,
  altKey,
  repeat,
  isComposing,
}: KeyboardEvent): boolean {
  // Not the repeats of a key held down: undoing step after step stays one burst.
  if (repeat || isComposing || MODIFIERS.has(key)) return false;
  if (altKey && !metaKey && TYPED_WITH_ALT.test(key)) return false;
  return ctrlKey || metaKey || altKey || SHORTCUT_KEY.test(key);
}

/** Whether `el` is somewhere inside a closed shadow root. */
function inClosedRoot(el: Element): boolean {
  const root = el.getRootNode?.() as Document | ShadowRoot | undefined;
  return (
    root !== undefined && 'host' in root && (root.mode === 'closed' || inClosedRoot(root.host))
  );
}

/** Whether `event`, caught on the window, is a press on `container`. */
function isPressOn(container: HTMLElement, event: PointerEvent): boolean {
  if (event.composedPath().includes(container)) return true;
  if (!inClosedRoot(container)) return false;
  // The window does not get to see what is in a closed root: what is there, under the pointer?
  const root = container.getRootNode() as Document | ShadowRoot;
  return container.contains(root.elementFromPoint(event.clientX, event.clientY));
}

/** Calls `leaving` each time the user may be leaving `container`. Returns a function that stops. */
export const onLeaving =
  (container: HTMLElement) =>
  (leaving: () => void): (() => void) => {
    const win = container.ownerDocument.defaultView;
    // Whether the last thing the user did was a press on the editor. Focus lost to nothing is then
    // no leaving: Safari gives a pressed button none, and a panel that is drawn again before the
    // press ends would miss the click.
    let pressed = false;
    const press = (event: PointerEvent) => {
      pressed = isPressOn(container, event);
      if (!pressed) leaving();
    };
    const key = (event: KeyboardEvent) => {
      pressed = false;
      if (isShortcut(event)) leaving();
    };
    // A microtask later, when the text edit that ends with the focus has stored its text.
    const blur = (event: FocusEvent) => {
      const to = event.relatedTarget as Node | null;
      if (to ? !container.contains(to) : !pressed) queueMicrotask(leaving);
    };
    // Capturing, so before the host's own listeners.
    win?.addEventListener('pointerdown', press, true);
    win?.addEventListener('keydown', key, true);
    win?.addEventListener('popstate', leaving, true);
    container.addEventListener('focusout', blur);
    return () => {
      win?.removeEventListener('pointerdown', press, true);
      win?.removeEventListener('keydown', key, true);
      win?.removeEventListener('popstate', leaving, true);
      container.removeEventListener('focusout', blur);
    };
  };
