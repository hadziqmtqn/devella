// The pen and highlighter tools: press and drag to draw freehand. Points come from every
// coalesced pointer sample (closer ones than 0.75 screen px are skipped); the pen keeps a pressure
// with each, the stylus's own or one simulated from speed. While drawing, the stroke shows in the
// active layer only; on release it is simplified and added in one store change, so a whole stroke
// is one undo step, and Esc drops it. Shift with the highlighter draws a straight line from where
// the press started. The tool stays picked, ready for the next stroke. The pen also turns a held
// stroke into a shape and erases what a scribble covers (pen-gesture.ts); either is one undo step.

import type { DrawingSettings } from '../drawing/settings';
import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { HighlightElement, StrokeElement } from '../model/types';
import type { SpatialIndex } from '../render/spatial';
import type { DocumentStore, Frozen } from '../store';
import { type InkSample, samplesOf } from './capture';
import { addInk, eraseInk, HIGHLIGHT_OPACITY, type InkKind, inkTarget } from './commands';
import type { LiveInkView } from './live';
import { PenGesture } from './pen-gesture';
import { PressureFilter } from './pressure';
import { addInkShape, inkShapeElement, inkShapeLook } from './shape';
import { simplify } from './simplify';

/** Screen px a sample must be from the last point to be kept. */
export const MIN_STEP_PX = 0.75;
/** RDP tolerance on release, screen px (the prototype's): the highlighter's line is wide. */
export const SIMPLIFY_PX: Readonly<Record<InkKind, number>> = Object.freeze({
  pen: 0.3,
  highlighter: 0.6,
});

export interface InkToolHost {
  readonly store: DocumentStore;
  /** What the tool draws with now: the tool strip's colour and thickness. */
  settings(): Readonly<DrawingSettings>;
  readonly live: LiveInkView;
  /** The spatial index, in step with the current document: what a scribble covers. */
  index(): SpatialIndex;
}

type Point3 = [number, number, number];

export class InkTool implements Tool {
  readonly id: InkKind;
  readonly cursor = 'crosshair';
  readonly #host: InkToolHost;

  constructor(kind: InkKind, host: InkToolHost) {
    this.id = kind;
    this.#host = host;
  }

  down(start: PointerInfo): Gesture {
    const { store, live } = this.#host;
    const kind = this.id;
    const doc = store.document;
    const zoom = doc.viewport.zoom;
    const { color, size } = this.#host.settings();
    const { sheet, origin } = inkTarget(doc, start.world);
    const first = samplesOf(start, zoom).at(-1) as InkSample;
    const pressure = new PressureFilter(first);
    let points: Point3[] = [[start.world.x, start.world.y, pressure.first]];
    let last = first;
    const sheetId = sheet?.id ?? null;
    const look = inkShapeLook(color);
    const pen =
      kind === 'pen'
        ? new PenGesture(
            () => points,
            (shape) =>
              live.show(() => ({
                element: inkShapeElement(shape, look, origin, sheetId, 'live'),
                sheetId,
              })),
          )
        : null;

    const preview = (): void =>
      live.show(() => ({ element: liveElement(kind, points, origin, color, size), sheetId }));
    const add = (p: PointerInfo): void => {
      // Held into a shape: the rest of the gesture only lets go.
      if (pen?.shape) return;
      let changed = false;
      for (const s of samplesOf(p, zoom)) {
        if (Math.hypot(s.clientX - last.clientX, s.clientY - last.clientY) < MIN_STEP_PX) continue;
        const point: Point3 = [s.x, s.y, pressure.next(s)];
        last = s;
        pen?.track(s.clientX, s.clientY);
        if (kind === 'highlighter' && p.shift) points = [points[0] as Point3, point];
        else points.push(point);
        changed = true;
      }
      if (changed) preview();
    };
    preview();
    pen?.track(first.clientX, first.clientY);

    return {
      cursor: this.cursor,
      move: add,
      end: (p) => {
        add(p);
        live.clear();
        const outcome = pen?.release(store.document, this.#host.index(), zoom) ?? { kind: 'ink' };
        if (outcome.kind === 'shape') {
          const at = { x: start.world.x, y: start.world.y };
          store.change((draft) => void addInkShape(draft, outcome.shape, at, look), {
            origin: 'user',
          });
          return;
        }
        if (outcome.kind === 'erase') {
          store.change((draft) => void eraseInk(draft, outcome.ids), { origin: 'user' });
          return;
        }
        const kept = simplify(points, SIMPLIFY_PX[kind] / zoom);
        if (kind === 'highlighter' && tooSmall(kept, zoom)) return;
        store.change((draft) => void addInk(draft, { kind, points: kept, color, size }), {
          origin: 'user',
        });
      },
      cancel: () => {
        pen?.stop();
        live.clear();
      },
    };
  }
}

// A highlighter press that hardly moved (under 3 screen px, the prototype's rule) marks nothing,
// so a stray click leaves no blot. A pen click leaves a dot.
function tooSmall(points: readonly Point3[], zoom: number): boolean {
  if (points.length < 2) return true;
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  }
  return Math.max(x2 - x1, y2 - y1) < 3 / zoom;
}

// The stroke so far as an element in its sheet's coordinates, at 0, 0, for the active layer.
function liveElement(
  kind: InkKind,
  points: readonly Point3[],
  origin: { x: number; y: number },
  color: string,
  size: number,
): Frozen<StrokeElement> | Frozen<HighlightElement> {
  const base = {
    id: 'live',
    parentId: null,
    x: 0,
    y: 0,
    rotation: 0,
    z: 0,
    locked: false,
    color,
    size,
  };
  if (kind === 'pen') {
    const rel = points.map(([x, y, p]): Point3 => [x - origin.x, y - origin.y, p]);
    return { ...base, type: 'stroke', tool: 'pen', points: rel };
  }
  const rel = points.map(([x, y]): [number, number] => [x - origin.x, y - origin.y]);
  return { ...base, type: 'highlight', opacity: HIGHLIGHT_OPACITY, points: rel };
}
