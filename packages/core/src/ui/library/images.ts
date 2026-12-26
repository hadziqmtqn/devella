// The pictures of the Library's tiles, drawn in turns (#312). Every SVG picture costs the browser
// a document of its own; 120 at once froze a slow phone for two seconds. So a turn draws a few and
// leaves the window a frame to react, the first rows first. A picture drawn before is used again
// when the panel is drawn anew: it neither costs anything nor flickers.

/** How long a turn may keep the window busy, ms. The picture it is at is finished first. */
const TURN_MS = 24;
/** The most a turn draws: Safari and Firefox load a picture later, so the clock does not see it. */
const TURN_PICTURES = 10;
/** Pictures kept for later when no tile shows them: clearing a search brings its icons back. */
const KEPT = 240;
/** How long a turn waits for a frame, ms: a hidden window has none, nor one closed meanwhile. */
const FRAME_MS = 250;

interface Waiting {
  img: HTMLImageElement;
  src: string;
  key: string;
}

export class TileImages {
  readonly #doc: Document;
  /** Waits until the window had a chance to react and to paint. */
  readonly #pause: () => Promise<void>;
  /** The pictures drawn, by key: of the tiles shown now, and of earlier ones, newest last. */
  #drawn = new Map<string, HTMLImageElement>();
  readonly #before = new Map<string, HTMLImageElement>();
  /** How many tiles shown now have the same source: each has a picture, and a key, of its own. */
  readonly #same = new Map<string, number>();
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
    for (const [key, img] of [...this.#drawn].reverse()) {
      before.delete(key);
      before.set(key, img);
    }
    let over = before.size - Math.max(KEPT, this.#drawn.size);
    for (const key of before.keys()) {
      if (over-- <= 0) break;
      before.delete(key);
    }
    this.#drawn = new Map();
    this.#same.clear();
    this.stop();
  }

  /** The picture of `src`: the one drawn before, or a new one that is drawn when its turn comes. */
  image(src: string): HTMLImageElement {
    const same = this.#same.get(src) ?? 0;
    this.#same.set(src, same + 1);
    const key = same ? `${same} ${src}` : src;
    const before = this.#before.get(key);
    if (before) {
      this.#before.delete(key);
      this.#drawn.set(key, before);
      return before;
    }
    const img = this.#doc.createElement('img');
    img.alt = '';
    img.draggable = false;
    if (src) {
      this.#waiting.push({ img, src, key });
      if (!this.#turns) void this.#draw();
    }
    return img;
  }

  /** What `img` shows. One that still waits is drawn now: its tile is pressed. */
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
      let left = TURN_PICTURES;
      do {
        const next = this.#waiting.shift();
        if (!next) break;
        this.#put(next);
        // Chromium loads the picture right after this step, before the next one: so the clock
        // counts it.
        await null;
        if (this.#turns !== turns) return;
        left -= 1;
      } while (left > 0 && performance.now() < until);
      await this.#pause();
      if (this.#turns !== turns) return;
    }
    this.#turns = null;
  }

  #put({ img, src, key }: Waiting): void {
    // One that cannot be loaded (an address, offline) is not kept: it is tried again next time.
    const forget = () => {
      for (const kept of [this.#drawn, this.#before]) {
        if (kept.get(key) === img) kept.delete(key);
      }
    };
    img.addEventListener('error', forget, { once: true });
    img.src = src;
    this.#drawn.set(key, img);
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
