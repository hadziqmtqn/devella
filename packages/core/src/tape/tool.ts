// The washi tape tool: drag to lay a strip from where the press started to where it ends (Shift
// turns it in 15° steps), or click for a short, slightly turned piece. The strip is in the
// document while it is laid, under one undo key, so it is one undo step and Esc takes it back. The
// tool stays picked for the next strip, as the pen does.

import type { DrawingSettings } from '../drawing/settings';
import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Point } from '../model/geometry';
import type { DocumentStore } from '../store';
import { addTape, stretchTape, TAPE_CLICK_LENGTH, TAPE_CLICK_TILT } from './commands';

/** Screen px a press must travel to lay a strip of the dragged length instead of the default. */
const DRAG_PX = 6;
const STEP = Math.PI / 12;

export interface TapeToolHost {
  readonly store: DocumentStore;
  /** The tool strip's tape settings. */
  settings(): Readonly<DrawingSettings>;
}

let gestures = 0;

export class TapeTool implements Tool {
  readonly id = 'washi';
  readonly cursor = 'crosshair';
  readonly #host: TapeToolHost;

  constructor(host: TapeToolHost) {
    this.#host = host;
  }

  down(start: PointerInfo): Gesture {
    const { store } = this.#host;
    gestures += 1;
    const key = `tape-lay-${gestures}`;
    const from = start.world;
    let id: string | null = null;

    const lay = (p: PointerInfo) => {
      const to = p.shift ? snapAngle(from, p.world) : p.world;
      store.change(
        (draft) => {
          if (id === null) id = addTape(draft, from, to, this.#host.settings());
          else stretchTape(draft, id, from, to);
        },
        { origin: 'user', key },
      );
    };

    return {
      cursor: this.cursor,
      move: (p) => {
        if (id === null && moved(start, p) < DRAG_PX) return;
        lay(p);
      },
      end: (p) => {
        if (id !== null) {
          lay(p);
          return;
        }
        // A click: a short piece centred where it landed, slightly turned as if torn off by hand.
        const half = TAPE_CLICK_LENGTH / 2;
        store.change(
          (draft) => {
            addTape(
              draft,
              { x: from.x - half, y: from.y + TAPE_CLICK_TILT / 2 },
              { x: from.x + half, y: from.y - TAPE_CLICK_TILT / 2 },
              this.#host.settings(),
            );
          },
          { origin: 'user', key },
        );
      },
      cancel: () => {
        if (id !== null) store.discard(key, 'user');
        id = null;
      },
    };
  }
}

/** `to` turned around `from` to the nearest 15°. */
export function snapAngle(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const angle = Math.round(Math.atan2(dy, dx) / STEP) * STEP;
  const len = Math.hypot(dx, dy);
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
}

function moved(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}
