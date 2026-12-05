// Keyboard cut, copy and paste. Ctrl/Cmd + X, C and V are left to the browser, which then sends
// its own cut, copy and paste events carrying the clipboard's data, with no permission prompt.
// Where a browser sends none (Safari with nothing selected), the key press does the work with the
// editor's own copy in memory, one task later. Events from text fields are left alone, so text
// being typed copies and pastes as text.

import { isEditable } from '../input/controller';

export type ClipboardAction = 'cut' | 'copy' | 'paste';

export interface ClipboardEventHandlers {
  /** Whether a cut, copy or paste with no data would do something now. */
  wants(action: ClipboardAction): boolean;
  /**
   * Does `action`. `data` is the event's clipboard: copy and cut write to it, paste reads it.
   * Without it (no event came), the editor's own copy is used. Returns whether it did something.
   */
  run(action: ClipboardAction, data: DataTransfer | null): boolean;
}

/** Listens on `target`. `key(action)` is called on the key press. Returns a stop function. */
export function bindClipboardEvents(
  target: EventTarget,
  handlers: ClipboardEventHandlers,
): { key(action: ClipboardAction): void; stop(): void } {
  let pending: ClipboardAction | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onEvent = (event: Event) => {
    const action = event.type as ClipboardAction;
    const awaited = pending === action;
    pending = null;
    if (event.defaultPrevented) return;
    if (isEditable(event.composedPath?.()[0] ?? event.target)) return;
    if (!awaited && !handlers.wants(action)) return;
    const data = (event as ClipboardEvent).clipboardData ?? null;
    if (handlers.run(action, data)) event.preventDefault();
  };

  for (const type of ['cut', 'copy', 'paste']) target.addEventListener(type, onEvent);
  return {
    key(action) {
      pending = action;
      if (timer !== null) clearTimeout(timer);
      // The browser's event, if any, comes while the key press is still being handled.
      timer = setTimeout(() => {
        timer = null;
        if (pending !== action) return;
        pending = null;
        handlers.run(action, null);
      }, 0);
    },
    stop() {
      if (timer !== null) clearTimeout(timer);
      for (const type of ['cut', 'copy', 'paste']) target.removeEventListener(type, onEvent);
    },
  };
}
