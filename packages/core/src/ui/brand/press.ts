// The press that takes the focus out of the rename field (rename.ts). The field closes with it, the
// brand bar gets another width and the toolbar moves to its new place, from under the finger: the
// release would land beside the button that was pressed, and no click would come of it. So the
// field stays until the press is over.
//
// A mouse takes the focus between `mousedown` and `mouseup`. A finger does so only once it is up
// again, when the browser sends the same two for a tap, so pointer events alone do not tell.

const DOWN = ['pointerdown', 'mousedown'] as const;
/** The ends of a press. After `contextmenu` a system menu may keep the release to itself. */
const UP = ['pointerup', 'mouseup', 'pointercancel', 'contextmenu'] as const;

export interface PressWatch {
  /** Whether a press is under way, anywhere on the page. */
  readonly down: boolean;
  /**
   * Calls `done` once the press is over: at its click, before the button hears of it, so that a menu
   * opens under the button's new place; or right after the release when no click comes of it.
   */
  after(done: () => void): void;
  /** Stops watching; what waits for the press is dropped. */
  stop(): void;
}

/** Watches the presses on `win`, wherever they are released. */
export function watchPress(win: Window | null | undefined): PressWatch {
  let down = false;
  let waiting: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    clearTimeout(timer);
    const done = waiting;
    waiting = null;
    done?.();
  };
  const onDown = () => {
    down = true;
  };
  // The click comes in the same task as the release, so before a timer.
  const onUp = () => {
    down = false;
    clearTimeout(timer);
    if (waiting) timer = setTimeout(finish);
  };
  // A release that never came, such as one outside the window: the mouse is back with no button held.
  const onMove = (event: PointerEvent) => {
    if (down && event.buttons === 0) onUp();
  };
  // Capturing, so before anything on the page can keep them from the window.
  for (const type of DOWN) win?.addEventListener(type, onDown, true);
  for (const type of UP) win?.addEventListener(type, onUp, true);
  win?.addEventListener('pointermove', onMove, true);
  win?.addEventListener('click', finish, true);
  return {
    get down() {
      return down;
    },
    after(done) {
      waiting = done;
    },
    stop() {
      clearTimeout(timer);
      waiting = null;
      for (const type of DOWN) win?.removeEventListener(type, onDown, true);
      for (const type of UP) win?.removeEventListener(type, onUp, true);
      win?.removeEventListener('pointermove', onMove, true);
      win?.removeEventListener('click', finish, true);
    },
  };
}
