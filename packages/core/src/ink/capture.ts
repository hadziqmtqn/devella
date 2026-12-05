// The pointer samples one move brings. Browsers send at most one pointermove a frame but keep the
// positions in between as coalesced events (spec, "Rendering dan input": `getCoalescedEvents()` so
// lines don't break into straight pieces). Each sample gets its world position from the move's
// own, by the screen distance between them. Needs no DOM: it reads the event's fields.

import type { PointerInfo } from '../input/controller';
import type { PressureSample } from './pressure';

/** One pointer position: in the world, and as the browser reported it (for pressure). */
export interface InkSample extends PressureSample {
  x: number;
  y: number;
}

type Reported = Pick<
  PointerEvent,
  'clientX' | 'clientY' | 'timeStamp' | 'pressure' | 'pointerType'
>;

const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** The samples of `pointer`'s event, oldest first, at `zoom`. */
export function samplesOf(pointer: PointerInfo, zoom: number): InkSample[] {
  const event = pointer.event as Partial<PointerEvent>;
  const coalesced =
    typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
  const events: Partial<Reported>[] = coalesced.length > 0 ? coalesced : [event];
  const cx = finite(event.clientX);
  const cy = finite(event.clientY);
  return events.map((e) => {
    const clientX = finite(e.clientX);
    const clientY = finite(e.clientY);
    return {
      x: pointer.world.x + (clientX - cx) / zoom,
      y: pointer.world.y + (clientY - cy) / zoom,
      clientX,
      clientY,
      time: finite(e.timeStamp),
      pressure: finite(e.pressure),
      pen: e.pointerType === 'pen',
    };
  });
}
