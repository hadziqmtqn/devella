// Dragging the handles of the one selected element: a side or corner resizes it (lining up with
// the blocks around it), the knob turns it. Each drag is one store change run, so one undo step,
// and a cancelled drag takes itself back.

import type { Gesture, PointerInfo } from '../input/controller';
import type { Element } from '../model';
import { centerOf, localBox, type Point, rotationOf, worldBox } from '../model/geometry';
import type { DocumentStore, Frozen } from '../store';
import { elementsById, originOf } from './hit';
import type { ToolOverlay } from './overlay';
import { type Alignment, bestAlign, guidesFor, SNAP_PX, type SnapTarget } from './snap';
import { applyResize, cursorFor, type Handle, rotateTo } from './transform';

/** What a handle drag needs from the select tool. */
export interface HandleHost {
  readonly store: DocumentStore;
  show(state: ToolOverlay): void;
}

let gestures = 0;

/** Resizing `element` by `handle`; `snapTargets` gives what its edges line up with. */
export function resizeDrag(
  host: HandleHost,
  element: Frozen<Element>,
  handle: Handle,
  start: PointerInfo,
  snapTargets: () => SnapTarget[],
): Gesture {
  const { store } = host;
  const key = `select-resize-${++gestures}`;
  const rotated = rotationOf(element) !== 0;
  // Snapping is off while a turned block resizes (its edges are not on the axes).
  const targets = rotated ? [] : snapTargets();
  const origin = originOf(store.document, element);
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  let changed = false;

  return {
    cursor: cursorFor(handle, rotationOf(element)),
    move: (p) => {
      const zoom = store.document.viewport.zoom;
      const threshold = SNAP_PX / zoom;
      const found: (Alignment | null)[] = [];
      const snap =
        p.alt || targets.length === 0
          ? undefined
          : (x: number | null, y: number | null) => {
              const ax = x === null ? null : bestAlign([x + ox], targets, 'x', threshold);
              const ay = y === null ? null : bestAlign([y + oy], targets, 'y', threshold);
              found.push(ax, ay);
              return {
                x: x === null ? null : x + (ax?.d ?? 0),
                y: y === null ? null : y + (ay?.d ?? 0),
              };
            };
      const dx = p.world.x - start.world.x;
      const dy = p.world.y - start.world.y;
      changed =
        store.change(
          (draft) => {
            draft.updateElement(element.id, (edit) =>
              applyResize(edit, element, handle, dx, dy, { shift: p.shift, snap }),
            );
          },
          { origin: 'user', key },
        ) || changed;
      const now = elementsById(store.document).get(element.id);
      const box = now && worldBox(now, origin);
      const guides =
        box && found.some(Boolean) ? guidesFor(box, targets, found, 0.5 / zoom) : undefined;
      host.show({ mode: 'resize', target: element.id, guides });
    },
    end: () => host.show({}),
    cancel: () => {
      if (changed) store.discard(key, 'user');
      host.show({});
    },
  };
}

/** Turning `element` around its centre by the knob; Shift steps by 15°. */
export function rotateDrag(
  host: HandleHost,
  element: Frozen<Element>,
  start: PointerInfo,
): Gesture {
  const { store } = host;
  const key = `select-rotate-${++gestures}`;
  const origin = originOf(store.document, element);
  const c = centerOf(localBox(element));
  const center = { x: c.x + (origin?.x ?? 0), y: c.y + (origin?.y ?? 0) };
  const angle = (p: Point) => Math.atan2(p.y - center.y, p.x - center.x);
  const from = angle(start.world);
  let changed = false;
  host.show({ mode: 'rotate', target: element.id });

  return {
    cursor: 'grabbing',
    move: (p) => {
      const rotation = rotateTo(element.rotation, from, angle(p.world), p.shift);
      changed =
        store.change(
          (draft) => {
            draft.updateElement(element.id, (edit) => {
              edit.rotation = rotation;
            });
          },
          { origin: 'user', key },
        ) || changed;
      host.show({ mode: 'rotate', target: element.id });
    },
    end: () => host.show({}),
    cancel: () => {
      if (changed) store.discard(key, 'user');
      host.show({});
    },
  };
}
