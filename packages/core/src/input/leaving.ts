// Tells when the user may be turning from the canvas to the page around it: a press outside it, a
// shortcut with Ctrl, Cmd or Alt (the host may have its own), or focus moving out. The host can
// answer by showing another document or by taking the canvas away, so an edit still waiting is sent
// first (store/settled.ts): sent later, it could end up in the document that is shown by then.
//
// This is a guess, and it stays a simple one. A plain key (J, Escape) does not count, nor does Alt
// with a symbol, and a host's capturing listener on the window that was there before the editor runs
// first. The edit then waits its 250 ms, as any other. A host that has to be sure reads
// getDocument() before it moves on.

const MODIFIERS: ReadonlySet<string> = new Set(['Control', 'Meta', 'Alt', 'AltGraph', 'Shift']);
/** What Alt types: AltGr, or Option on a Mac (@, €, ø, an accent). A plain letter or digit is not. */
const TYPED_WITH_ALT = /^([^a-z0-9]|Dead)$/iu;

/** Whether a key may be a shortcut: held with Ctrl, Cmd or Alt, and typing nothing. */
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
  return ctrlKey || metaKey || altKey;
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

/**
 * Calls its listener each time the user may be leaving `container`, but not while they are
 * `dragging` something: the document is half-way then. Returns a function that stops.
 */
export const onLeaving =
  (container: HTMLElement, dragging: () => boolean) =>
  (listener: () => void): (() => void) => {
    const win = container.ownerDocument.defaultView;
    const leaving = () => {
      if (!dragging()) listener();
    };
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
    // Capturing, so before the host's listeners on anything inside the window.
    win?.addEventListener('pointerdown', press, true);
    win?.addEventListener('keydown', key, true);
    container.addEventListener('focusout', blur);
    return () => {
      win?.removeEventListener('pointerdown', press, true);
      win?.removeEventListener('keydown', key, true);
      container.removeEventListener('focusout', blur);
    };
  };
