// Dragging a selected line's handles with the select tool. An end lets go of its block while it
// is dragged and attaches to the block (or table row) it is dropped on; the block is outlined
// meanwhile. Alt keeps it free, Shift turns it in 45° steps around the other end, and a free end
// lines up with nearby blocks. The bend handle bends a curve (a straight line becomes one) or
// moves an elbow's middle segment. Each drag is one undo step; Esc takes it back.

import type { Gesture, PointerInfo } from '../input/controller';
import type { Binding, Element, ShapeElement } from '../model';
import { isLine, type Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { originOf } from '../selection/hit';
import type { ToolOverlay } from '../selection/overlay';
import { type Alignment, bestAlign, guidesFor, SNAP_PX, type SnapTarget } from '../selection/snap';
import type { Handle } from '../selection/transform';
import type { DocumentStore, Frozen } from '../store';
import { BIND_PX, bindHint, bindingAt, bindTargetAt } from './bind';
import { bendFor } from './route';
import { stepped } from './tool';

/** Screen px under which a bend snaps back to none. */
const STRAIGHT_PX = 6;

export interface LineHandleHost {
  readonly store: DocumentStore;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  show(state: ToolOverlay): void;
}

let gestures = 0;

/**
 * The drag of `handle` on line `element`, or null when it is not a line's handle (the select tool
 * then resizes as usual). `snapTargets` gives what a free end lines up with.
 */
export function lineHandleDrag(
  host: LineHandleHost,
  element: Frozen<Element>,
  handle: Handle,
  start: PointerInfo,
  snapTargets: () => SnapTarget[],
): Gesture | null {
  if (!isLine(element)) return null;
  if (handle === 'bend') return bendDrag(host, element);
  if (handle === 'start' || handle === 'end') {
    return endDrag(host, element, handle, start, snapTargets);
  }
  return null;
}

function endDrag(
  host: LineHandleHost,
  line: Frozen<ShapeElement>,
  handle: 'start' | 'end',
  start: PointerInfo,
  snapTargets: () => SnapTarget[],
): Gesture {
  const { store } = host;
  const key = `line-end-${++gestures}`;
  const origin = originOf(store.document, line);
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  const head = { x: line.x, y: line.y };
  const tail = { x: line.x + line.width, y: line.y + line.height };
  const [from, fixed] = handle === 'start' ? [head, tail] : [tail, head];
  const other = handle === 'start' ? line.endBinding : line.startBinding;
  const skip = new Set(other ? [other.elementId] : []);
  let targets: SnapTarget[] | null = null;
  let changed = false;

  return {
    cursor: 'crosshair',
    move: (p) => {
      const doc = store.document;
      const zoom = doc.viewport.zoom;
      let moved: Point = {
        x: from.x + p.world.x - start.world.x,
        y: from.y + p.world.y - start.world.y,
      };
      if (p.shift) moved = stepped(fixed, moved);
      let binding: Binding | null = null;
      if (!p.alt) {
        const at = { x: moved.x + ox, y: moved.y + oy };
        const el = bindTargetAt(doc, host.index(), at, BIND_PX / zoom, skip);
        binding = el && bindingAt(doc, el, at);
      }
      let found: (Alignment | null)[] = [];
      if (!binding && !p.alt && !p.shift) {
        targets ??= snapTargets();
        const threshold = SNAP_PX / zoom;
        found = [
          bestAlign([moved.x + ox], targets, 'x', threshold),
          bestAlign([moved.y + oy], targets, 'y', threshold),
        ];
        moved = { x: moved.x + (found[0]?.d ?? 0), y: moved.y + (found[1]?.d ?? 0) };
      }
      const [a, b] = handle === 'start' ? [moved, fixed] : [fixed, moved];
      changed =
        store.change(
          (draft) => {
            draft.updateElement(line.id, (edit) => {
              if (edit.type !== 'shape') return;
              edit.x = a.x;
              edit.y = a.y;
              edit.width = b.x - a.x;
              edit.height = b.y - a.y;
              const end = handle === 'start' ? 'startBinding' : 'endBinding';
              if (binding) edit[end] = binding;
              else delete edit[end];
            });
          },
          { origin: 'user', key },
        ) || changed;
      const point = { x: moved.x + ox, y: moved.y + oy, width: 0, height: 0 };
      const guides =
        targets && found.some(Boolean) ? guidesFor(point, targets, found, 0.5 / zoom) : undefined;
      host.show({ mode: 'resize', target: line.id, guides, bind: bindHint(binding) });
    },
    end: () => host.show({}),
    cancel: () => {
      if (changed) store.discard(key, 'user');
      host.show({});
    },
  };
}

// The bend handle follows the pointer itself, wherever on it the press was.
function bendDrag(host: LineHandleHost, line: Frozen<ShapeElement>): Gesture {
  const { store } = host;
  const key = `line-bend-${++gestures}`;
  const origin = originOf(store.document, line);
  let changed = false;

  return {
    cursor: 'move',
    move: (p) => {
      const at = { x: p.world.x - (origin?.x ?? 0), y: p.world.y - (origin?.y ?? 0) };
      const next = bendFor(line, at, STRAIGHT_PX / store.document.viewport.zoom);
      if (!next) return;
      changed =
        store.change(
          (draft) => {
            draft.updateElement(line.id, (edit) => {
              if (edit.type !== 'shape') return;
              edit.route = next.route;
              edit.bend = next.bend;
            });
          },
          { origin: 'user', key },
        ) || changed;
      host.show({ mode: 'resize' });
    },
    end: () => host.show({}),
    cancel: () => {
      if (changed) store.discard(key, 'user');
      host.show({});
    },
  };
}
