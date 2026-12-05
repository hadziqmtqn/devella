// Dragging the group frame's handles (group-transform.ts): a corner scales every selected element
// from the opposite corner, the knob turns them around the frame's centre. Locked elements shape
// the frame but stay as they are, as the prototype. Every move works from the elements as the
// drag started, so nothing drifts; each drag is one store change run, so one undo step, and a
// cancelled drag takes itself back.

import type { Gesture, PointerInfo } from '../input/controller';
import type { Element } from '../model';
import { centerOf, type Point } from '../model/geometry';
import type { Frozen } from '../store';
import {
  type GroupHandle,
  groupAngle,
  groupBox,
  groupCursor,
  rotateElement,
  scaleCorners,
  scaleElement,
  scaleFactor,
} from './group-transform';
import type { HandleHost } from './handles';
import { elementsById, originOf } from './hit';

let gestures = 0;

/** Dragging `handle` of the frame around the selected `ids`. */
export function groupDrag(
  host: HandleHost,
  ids: readonly string[],
  handle: GroupHandle,
  start: PointerInfo,
): Gesture | null {
  const { store } = host;
  const doc = store.document;
  const box = groupBox(doc, ids);
  if (!box) return null;
  const byId = elementsById(doc);
  const origs = ids
    .map((id) => byId.get(id))
    .filter((el): el is Frozen<Element> => el !== undefined && !el.locked)
    .map((el) => ({ el, origin: originOf(doc, el) }));
  if (origs.length === 0) return null;
  const key = `group-${handle === 'rotate' ? 'rotate' : 'scale'}-${++gestures}`;
  const mode = handle === 'rotate' ? 'rotate' : 'resize';
  let changed = false;

  let apply: (p: PointerInfo) => void;
  if (handle === 'rotate') {
    const pivot = centerOf(box);
    const angle = (p: Point) => Math.atan2(p.y - pivot.y, p.x - pivot.x);
    const from = angle(start.world);
    apply = (p) => {
      const deg = groupAngle(from, angle(p.world), p.shift);
      run((edit, el, origin) => rotateElement(edit, el, origin, deg, pivot));
    };
  } else {
    const [anchor, corner] = scaleCorners(box, handle);
    apply = (p) => {
      const k = scaleFactor(anchor, corner, p.world);
      run((edit, el, origin) => scaleElement(edit, el, origin, k, anchor));
    };
  }

  function run(
    each: (edit: Element, orig: Frozen<Element>, origin: Point | undefined) => void,
  ): void {
    changed =
      store.change(
        (draft) => {
          for (const { el, origin } of origs) {
            draft.updateElement(el.id, (edit) => each(edit, el, origin));
          }
        },
        { origin: 'user', key },
      ) || changed;
  }

  host.show({ mode });
  return {
    cursor: handle === 'rotate' ? 'grabbing' : groupCursor(handle),
    move: (p) => {
      apply(p);
      host.show({ mode });
    },
    end: () => host.show({}),
    cancel: () => {
      if (changed) store.discard(key, 'user');
      host.show({});
    },
  };
}
