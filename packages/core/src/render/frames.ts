// Drawing at most once per frame, and only after something asked for it; background tabs get no
// frames at all. A frame draws the whole scene again only after a document change or a resize;
// otherwise it only puts in elements a pan step left waiting, and the cheap overlays follow the
// selection and the tool without touching the scene.

export interface FrameHost {
  /**
   * Draws a frame: the whole scene again when `scene` is true, otherwise only what a pan step
   * left waiting. Returns true while elements are still waiting, so the next frame goes on.
   */
  draw(scene: boolean): boolean;
  /** Runs after each frame's drawing: the overlays, and what follows the drawn viewport. */
  drawn(): void;
}

export class FrameLoop {
  readonly #win: Window | null;
  readonly #host: FrameHost;
  #cancel: (() => void) | null = null;
  #scene = false;

  constructor(win: Window | null, host: FrameHost) {
    this.#win = win;
    this.#host = host;
  }

  /** Asks for a frame; with `scene`, one that draws the scene again. */
  request(scene: boolean): void {
    if (scene) this.#scene = true;
    this.#cancel ??= this.#schedule();
  }

  /** Drops the frame asked for, if any (the editor is going). */
  cancel(): void {
    this.#cancel?.();
  }

  readonly #frame = (): void => {
    this.#cancel = null;
    const scene = this.#scene;
    this.#scene = false;
    // A pan step puts its off-screen elements in over a few frames, not all in one.
    if (this.#host.draw(scene)) this.#cancel = this.#schedule();
    this.#host.drawn();
  };

  #schedule(): () => void {
    const win = this.#win;
    if (win?.requestAnimationFrame) {
      const id = win.requestAnimationFrame(this.#frame);
      return () => win.cancelAnimationFrame(id);
    }
    const id = setTimeout(this.#frame, 16);
    return () => clearTimeout(id);
  }
}
