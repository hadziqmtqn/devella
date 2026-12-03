// The rectangle, ellipse and diamond tools: drag to draw a shape (Shift keeps it square or
// round), or click for one of the default size. The shape is in the document while it is drawn,
// under one undo key, so it is one undo step and Esc takes it back. Afterwards the new shape is
// selected and the editor goes back to the select tool.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { DocumentStore } from '../store';
import { addShape, boxFrom, resizeShape, type ShapeDefaults, type ShapeStyle } from './commands';
import type { BoxShapeKind } from './paths';

/**
 * Defaults for new rectangles, ellipses and diamonds, shared by the three tools: `stroke` (also
 * the label's colour), `fill`, `fillStyle`, `edges`, `strokeStyle` (sloppiness), `strokeDash`,
 * `wobble`, and the label's `font` and `fontSize`. `shapeDefaults` merges them.
 */
export type ShapeToolOptions = ShapeStyle;

/** Screen px a press must travel to draw a shape of the dragged size instead of the default. */
const DRAG_PX = 6;

export interface ShapeToolHost {
  readonly store: DocumentStore;
  defaults(): ShapeDefaults;
  /** Shape `id` was made: the editor selects it and goes back to the select tool. */
  made(id: string): void;
}

let gestures = 0;

export class ShapeTool implements Tool {
  readonly id: BoxShapeKind;
  readonly cursor = 'crosshair';
  readonly #host: ShapeToolHost;

  constructor(kind: BoxShapeKind, host: ShapeToolHost) {
    this.id = kind;
    this.#host = host;
  }

  down(start: PointerInfo): Gesture {
    const { store } = this.#host;
    gestures += 1;
    const key = `shape-draw-${gestures}`;
    let id: string | null = null;

    const draw = (p: PointerInfo) => {
      const { from, to } = boxFrom(start.world, p.world, p.shift);
      store.change(
        (draft) => {
          if (id === null) id = addShape(draft, this.id, from, to, this.#host.defaults());
          else resizeShape(draft, id, from, to);
        },
        { origin: 'user', key },
      );
    };

    return {
      cursor: this.cursor,
      move: (p) => {
        if (id === null && dragged(start, p) < DRAG_PX) return;
        draw(p);
      },
      end: (p) => {
        if (id === null) {
          // A click: a shape of the default size, centred where it landed.
          store.change(
            (draft) => {
              id = addShape(draft, this.id, start.world, null, this.#host.defaults());
            },
            { origin: 'user', key },
          );
        } else {
          draw(p);
        }
        if (id !== null) this.#host.made(id);
      },
      cancel: () => {
        if (id !== null) store.discard(key, 'user');
        id = null;
      },
    };
  }
}

function dragged(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}
