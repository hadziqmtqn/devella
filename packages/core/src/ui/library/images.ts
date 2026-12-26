// The pictures of the Library's tiles, drawn in turns (#312). Every SVG picture costs the browser
// a document of its own; 120 at once froze a slow phone for two seconds. So a turn draws a few and
// leaves the window a frame to react, the first rows first. A picture drawn before is used again
// when the panel is drawn anew: it neither costs anything nor flickers.

/** How long a turn may keep the window busy, ms. The picture it is at is finished first. */
const TURN_MS = 24;
/** Pictures kept for later when no tile shows them: clearing a search brings its icons back. */
const KEPT = 240;
/** How long a turn waits for a frame, ms: a hidden window has none, nor one closed meanwhile. */
const FRAME_MS = 250;

interface Waiting {
  img: HTMLImageElement;
  src: string;
}

export class TileImages {
  readonly #doc: Document;
  /** Waits until the window had a chance to react and to paint. */
  readonly #pause: () => Promise<void>;
  /** The pictures drawn, by source: of the tiles shown now, and of earlier ones, newest last. */
  #drawn = new Map<string, HTMLImageElement>();
  readonly #before = new Map<string, HTMLImageElement>();
  #waiting: Waiting[] = [];
  /** The turns going on, or null; replaced ones end by themselves. */
  #turns: symbol | null = null;

  constructor(doc: Document, pause: () => Promise<void>) {
    this.#doc = doc;
    this.#pause = pause;
  }

  /** New tiles take the place of the ones shown: what still waited is not drawn any more. */
  renew(): void {
    const before = this.#before;
    // The first rows go in last: they are the ones a cleared search shows again.
    for (const [src, img] of [...this.#drawn].reverse()) {
      before.delete(src);
      before.set(src, img);
    }
    let over = before.size - Math.max(KEPT, this.#drawn.size);
    for (const src of before.keys()) {
      if (over-- <= 0) break;
      before.delete(src);
    }
    this.#drawn = new Map();
    this.stop();
  }

  /** The picture of `src`: the one drawn before, or a new one that is drawn when its turn comes. */
  image(src: string): HTMLImageElement {
    const before = this.#before.get(src);
    if (before) {
      this.#before.delete(src);
      this.#drawn.set(src, before);
      return before;
    }
    const img = this.#doc.createElement('img');
    img.alt = '';
    img.draggable = false;
    if (src) {
      this.#waiting.push({ img, src });
      if (!this.#turns) void this.#draw();
    }
    return img;
  }

  /** What `img` shows. One that still waits is drawn now: its tile is being dragged. */
  source(img: HTMLImageElement): string {
    const at = this.#waiting.findIndex((waiting) => waiting.img === img);
    const [next] = at < 0 ? [] : this.#waiting.splice(at, 1);
    if (next) this.#put(next);
    return img.src;
  }

  /** Draws nothing more until new pictures are asked for: the panel closed. */
  stop(): void {
    this.#waiting = [];
    this.#turns = null;
  }

  async #draw(): Promise<void> {
    const turns = Symbol();
    this.#turns = turns;
    while (this.#waiting.length > 0) {
      const until = performance.now() + TURN_MS;
      do {
        const next = this.#waiting.shift();
        if (!next) break;
        this.#put(next);
        // The browser loads the picture right after this step, before the next one: so the clock
        // counts it.
        await null;
        if (this.#turns !== turns) return;
      } while (performance.now() < until);
      await this.#pause();
      if (this.#turns !== turns) return;
    }
    this.#turns = null;
  }

  #put({ img, src }: Waiting): void {
    // One that cannot be loaded (an address, offline) is not kept: it is tried again next time.
    const forget = () => {
      for (const kept of [this.#drawn, this.#before]) {
        if (kept.get(src) === img) kept.delete(src);
      }
    };
    img.addEventListener('error', forget, { once: true });
    img.src = src;
    this.#drawn.set(src, img);
  }
}

/** Waits for `win`'s next frame, but not for good when none comes. */
export function nextFrame(win: Window | null): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(resolve, win?.requestAnimationFrame ? FRAME_MS : 16);
    win?.requestAnimationFrame?.(() => {
      clearTimeout(late);
      resolve();
    });
  });
}
