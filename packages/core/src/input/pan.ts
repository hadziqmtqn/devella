// A drag that pans the canvas: Space + drag, the middle button and the hand tool. Panning only
// changes the viewport, which is saved but is not an undo step; Esc puts the view back.

import type { Gesture, InputHost } from './controller';
import { type Point, panBy } from './viewport';

/** Follows a drag from `start` (screen px) by moving the viewport with the pointer. */
export function panGesture(
  host: Pick<InputHost, 'getViewport' | 'setViewport'>,
  start: Point,
): Gesture {
  let last = start;
  const from = host.getViewport();
  return {
    cursor: 'grabbing',
    pan: true,
    move: ({ screen }) => {
      host.setViewport(panBy(host.getViewport(), screen.x - last.x, screen.y - last.y));
      last = screen;
    },
    end: () => {},
    cancel: () => host.setViewport(from),
  };
}
