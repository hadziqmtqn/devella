// Dragging a page row to a new place in the Pages panel. A press that moves 4 px starts the drag;
// the row under the pointer shows a line above or below it (above its middle: before it). On
// release the page moves there: one `reorderSheet`, so one undo step. A press that never moved is
// a click and is left to the row's click handler.

const SLOP = 4;

export interface DragHost {
  /** The rows, in page order. */
  rows(): HTMLElement[];
  /** Whether row `row` can be dragged (a cover can't). */
  canDrag(row: HTMLElement): boolean;
  /** Moves the page of `row` to `index` in page order. */
  move(row: HTMLElement, index: number): void;
}

/** Where a row dropped at `pointerY` goes: its index in page order once taken out. */
export function dropIndex(
  from: number,
  boxes: readonly { top: number; bottom: number }[],
  pointerY: number,
): { index: number; target: number; side: 'before' | 'after' } {
  let target = boxes.length - 1;
  for (const [i, box] of boxes.entries()) {
    if (pointerY < box.bottom) {
      target = i;
      break;
    }
  }
  const box = boxes[target];
  const side = box && pointerY < (box.top + box.bottom) / 2 ? 'before' : 'after';
  const at = side === 'before' ? target : target + 1;
  return { index: at > from ? at - 1 : at, target, side };
}

/** Lets rows in `list` be dragged. Returns a function that stops. */
export function bindRowDrag(list: HTMLElement, host: DragHost): () => void {
  let press: { row: HTMLElement; id: number; y: number; dragging: boolean } | null = null;
  let suppressClick = false;

  const clearMarks = () => {
    for (const row of host.rows()) row.removeAttribute('data-drop');
  };
  const drop = (y: number) => {
    const rows = host.rows();
    const from = rows.indexOf(press?.row as HTMLElement);
    const boxes = rows.map((row) => {
      const r = row.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
    return { rows, ...dropIndex(from, boxes, y) };
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || press) return;
    suppressClick = false;
    const row = (event.target as Element | null)?.closest?.('[data-page]') as HTMLElement | null;
    if (!row || !list.contains(row) || !host.canDrag(row)) return;
    if ((event.target as Element).closest('input')) return;
    press = { row, id: event.pointerId, y: event.clientY, dragging: false };
  };
  const move = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    if (!press.dragging) {
      if (Math.abs(event.clientY - press.y) < SLOP) return;
      press.dragging = true;
      press.row.setAttribute('data-dragging', '');
      press.row.setPointerCapture?.(event.pointerId);
    }
    event.preventDefault();
    clearMarks();
    const { rows, target, side } = drop(event.clientY);
    const over = rows[target];
    if (over && over !== press.row) over.setAttribute('data-drop', side);
  };
  const up = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    const done = press;
    press = null;
    if (!done.dragging) return;
    done.row.removeAttribute('data-dragging');
    clearMarks();
    suppressClick = true;
    const { index } = drop(event.clientY);
    host.move(done.row, index);
  };
  const cancel = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    press.row.removeAttribute('data-dragging');
    press = null;
    clearMarks();
  };
  // The click that ends a drag does not open the page.
  const click = (event: MouseEvent) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopPropagation();
    event.preventDefault();
  };
  const listeners: [string, EventListener, boolean][] = [
    ['pointerdown', down as EventListener, false],
    ['pointermove', move as EventListener, false],
    ['pointerup', up as EventListener, false],
    ['pointercancel', cancel as EventListener, false],
    ['click', click as EventListener, true],
  ];
  for (const [type, fn, capture] of listeners) list.addEventListener(type, fn, capture);
  return () => {
    for (const [type, fn, capture] of listeners) list.removeEventListener(type, fn, capture);
  };
}
