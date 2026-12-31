// What the user is busy with on the canvas: typing in a block, or dragging (moving, resizing,
// rotating, drawing). UI that sits over the canvas, such as the quick-settings bubble, hides
// meanwhile. A pan is not a drag: UI follows the canvas while it pans. View state only.

/** What the user is doing on the canvas right now. */
export interface EditorActivity {
  /** The id of the block being typed in, or null. */
  typing: string | null;
  /**
   * The tool whose block is being typed in, just made: 'text' for a text box placed by the text
   * tool or a double-click on paper, 'note' for a note. The toolbar shows it pressed meanwhile
   * (prototype, 11 Dec). Null otherwise, and while typing into a block that was already there.
   */
  placing: 'text' | 'note' | null;
  /** True while a press on the canvas is being dragged (not a pan). */
  dragging: boolean;
  /**
   * The name of the `.devella` file that is being opened in place of the document (`importArchive`),
   * empty when it came without one; null otherwise. The built-in UI lets nobody edit meanwhile.
   */
  opening: string | null;
}

export class Activity {
  #state: Readonly<EditorActivity> = Object.freeze({
    typing: null,
    placing: null,
    dragging: false,
    opening: null,
  });
  readonly #listeners = new Set<(activity: Readonly<EditorActivity>) => void>();
  #pressed = false;
  #waiting: (() => void)[] = [];

  get state(): Readonly<EditorActivity> {
    return this.#state;
  }

  /** Changes part of the activity; listeners hear of a real change. */
  set(change: Partial<EditorActivity>): void {
    const next = { ...this.#state, ...change };
    const now = this.#state;
    if (
      next.typing === now.typing &&
      next.placing === now.placing &&
      next.dragging === now.dragging &&
      next.opening === now.opening
    )
      return;
    this.#state = Object.freeze(next);
    for (const listener of [...this.#listeners]) listener(this.#state);
  }

  /** Whether a tool holds a press on the canvas (not a pan), also one that has not moved yet. */
  get pressed(): boolean {
    return this.#pressed;
  }

  /** A press with a tool began or ended. */
  press(pressed: boolean): void {
    this.#pressed = pressed;
    if (!pressed) this.#release();
  }

  /**
   * Resolves when no tool holds a press, what it did being in the document by then; also when the
   * editor goes.
   */
  released(): Promise<void> {
    if (!this.#pressed) return Promise.resolve();
    return new Promise((resolve) => this.#waiting.push(resolve));
  }

  on(listener: (activity: Readonly<EditorActivity>) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clearListeners(): void {
    this.#listeners.clear();
    this.#release();
  }

  #release(): void {
    for (const resolve of this.#waiting.splice(0)) resolve();
  }
}
