// What the user is busy with on the canvas: typing in a block, or dragging (moving, resizing,
// rotating, drawing). UI that sits over the canvas, such as the quick-settings bubble, hides
// meanwhile. A pan is not a drag: UI follows the canvas while it pans. View state only.

/** What the user is doing on the canvas right now. */
export interface EditorActivity {
  /** The id of the block being typed in, or null. */
  typing: string | null;
  /** True while a press on the canvas is being dragged (not a pan). */
  dragging: boolean;
}

export class Activity {
  #state: Readonly<EditorActivity> = Object.freeze({ typing: null, dragging: false });
  readonly #listeners = new Set<(activity: Readonly<EditorActivity>) => void>();

  get state(): Readonly<EditorActivity> {
    return this.#state;
  }

  /** Changes part of the activity; listeners hear of a real change. */
  set(change: Partial<EditorActivity>): void {
    const next = { ...this.#state, ...change };
    if (next.typing === this.#state.typing && next.dragging === this.#state.dragging) return;
    this.#state = Object.freeze(next);
    for (const listener of [...this.#listeners]) listener(this.#state);
  }

  on(listener: (activity: Readonly<EditorActivity>) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clearListeners(): void {
    this.#listeners.clear();
  }
}
