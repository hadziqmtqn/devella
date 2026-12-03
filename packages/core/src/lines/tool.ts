// The line and arrow tools (L and A): drag from one point to another, or click for a line of 160
// px. An end pressed or dropped on a block attaches to it (to a table's body row when it lands on
// one), and the block it would attach to is outlined while the pointer is over it; Alt draws
// without attaching, Shift turns the line in 45° steps. The line is in the document while it is
// drawn, under one undo key, so it is one undo step and Esc takes it back. A line from one table
// row to another becomes an S-curve. Afterwards the new line is selected and the editor goes back
// to the select tool.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Binding, Element } from '../model';
import type { Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore, Frozen } from '../store';
import { BIND_PX, bindHint, bindingAt, bindTargetAt } from './bind';
import {
  addLine,
  drawLineTo,
  type LineDefaults,
  type LineKind,
  type LineStyle,
  rowToRow,
} from './commands';

/**
 * Defaults for new lines and arrows, shared by both tools: `stroke` (also the label's colour),
 * `strokeStyle` (sloppiness), `strokeDash`, `wobble`, `route`, and the label's `font` and
 * `fontSize`. `lineDefaults` merges them.
 */
export type LineToolOptions = LineStyle;

/** Screen px a press must travel to draw the dragged line instead of a click's. */
const DRAG_PX = 6;

export interface LineToolHost {
  readonly store: DocumentStore;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  show(state: ToolOverlay): void;
  defaults(): LineDefaults;
  /** Line `id` was made: the editor selects it and goes back to the select tool. */
  made(id: string): void;
}

let gestures = 0;

export class LineTool implements Tool {
  readonly id: LineKind;
  readonly cursor = 'crosshair';
  readonly #host: LineToolHost;

  constructor(kind: LineKind, host: LineToolHost) {
    this.id = kind;
    this.#host = host;
  }

  hover(pointer: PointerInfo): void {
    const target = pointer.alt ? null : this.#target(pointer.world);
    this.#host.show({ bind: bindHint(target) });
  }

  deactivate(): void {
    this.#host.show({});
  }

  down(start: PointerInfo): Gesture {
    const { store } = this.#host;
    const show = (state: ToolOverlay) => this.#host.show(state);
    gestures += 1;
    const key = `line-draw-${gestures}`;
    let id: string | null = null;
    const startBinding = start.alt ? null : this.#target(start.world);
    const skip = new Set(startBinding ? [startBinding.elementId] : []);

    const draw = (p: PointerInfo) => {
      const to = p.shift ? stepped(start.world, p.world) : p.world;
      const endBinding = p.alt ? null : this.#target(to, skip);
      store.change(
        (draft) => {
          if (id === null) {
            id = addLine(draft, this.id, start.world, to, this.#host.defaults(), {
              startBinding,
              endBinding,
            });
          } else {
            drawLineTo(draft, id, to, endBinding);
          }
        },
        { origin: 'user', key },
      );
      show({ bind: bindHint(endBinding) });
    };

    return {
      cursor: this.cursor,
      move: (p) => {
        if (id === null && dragged(start, p) < DRAG_PX) return;
        draw(p);
      },
      end: (p) => {
        if (id === null) {
          // A click: a line of the default length, running right from where it landed.
          store.change(
            (draft) => {
              id = addLine(draft, this.id, start.world, null, this.#host.defaults(), {
                startBinding,
              });
            },
            { origin: 'user', key },
          );
        } else {
          draw(p);
          const made = id;
          // Row to row reads best as an S-curve.
          store.change(
            (draft) => {
              draft.updateElement(made, (edit) => {
                if (edit.type !== 'shape' || (edit.route ?? 'straight') !== 'straight') return;
                if (rowToRow(edit)) edit.route = 'smooth';
              });
            },
            { origin: 'user', key },
          );
        }
        show({});
        if (id !== null) this.#host.made(id);
      },
      cancel: () => {
        if (id !== null) store.discard(key, 'user');
        id = null;
        show({});
      },
    };
  }

  // What an end at `at` attaches to, passing over `skip`.
  #target(at: Point, skip?: ReadonlySet<string>): Binding | null {
    const doc = this.#host.store.document;
    const el: Frozen<Element> | null = bindTargetAt(
      doc,
      this.#host.index(),
      at,
      BIND_PX / doc.viewport.zoom,
      skip,
    );
    return el && bindingAt(doc, el, at);
  }
}

/** `to` turned around `from` to the nearest 45° step, at the same distance. */
export function stepped(from: Point, to: Point): Point {
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
}

function dragged(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}
