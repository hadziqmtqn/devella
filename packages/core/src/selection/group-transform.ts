// Transforming several elements at once (spec, "Transformasi grup"): a selection of more than one
// element gets a frame with corner handles that scale everything from the opposite corner, and a
// knob that turns everything around the frame's centre. Pure maths on elements, in world
// coordinates; the gestures in group-handles.ts run it inside a store change.

import type { Document, Element, TextStyle } from '../model';
import {
  type Box,
  canRotate,
  centerOf,
  isLine,
  localBox,
  normalizeAngle,
  type Point,
  rotatePoint,
  unionBox,
  worldBox,
} from '../model/geometry';
import type { Frozen } from '../store';
import { elementsById, originOf } from './hit';

/** Screen px between the selected elements and the group frame, as the prototype. */
export const GROUP_PAD = 6;
/** Screen px from the frame's top-right corner to the knob, along each axis. */
export const GROUP_KNOB = 16;
/** Screen px around a handle's centre that still grabs it. */
const REACH = 7;
/** The smallest and largest scale one drag gives, as the prototype. */
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 20;
/** Shift turns the group in steps of this many degrees. */
export const GROUP_ROTATE_STEP = 15;

export type GroupHandle = 'nw' | 'ne' | 'se' | 'sw' | 'rotate';

/** The selected elements that exist in `doc`. */
function selected(doc: Frozen<Document>, ids: readonly string[]): Frozen<Element>[] {
  const byId = elementsById(doc);
  return ids.map((id) => byId.get(id)).filter((el): el is Frozen<Element> => el !== undefined);
}

/**
 * The box around every selected element as drawn (locked ones included: they shape the frame but
 * do not move), in world coordinates; null for none.
 */
export function groupBox(doc: Frozen<Document>, ids: readonly string[]): Box | null {
  return unionBox(selected(doc, ids).map((el) => worldBox(el, originOf(doc, el))));
}

/** Whether `ids` get a group frame: more than one element, not all of them locked. */
export function hasGroupFrame(doc: Frozen<Document>, ids: readonly string[]): boolean {
  const els = selected(doc, ids);
  return els.length > 1 && els.some((el) => !el.locked);
}

/** The group frame's handles in world coordinates at `zoom`; none without a frame. */
export function groupHandlePoints(
  doc: Frozen<Document>,
  ids: readonly string[],
  zoom: number,
): { handle: GroupHandle; at: Point }[] {
  if (!hasGroupFrame(doc, ids)) return [];
  const b = groupBox(doc, ids) as Box;
  const p = GROUP_PAD / zoom;
  const x1 = b.x - p;
  const y1 = b.y - p;
  const x2 = b.x + b.width + p;
  const y2 = b.y + b.height + p;
  return [
    { handle: 'nw', at: { x: x1, y: y1 } },
    { handle: 'ne', at: { x: x2, y: y1 } },
    { handle: 'se', at: { x: x2, y: y2 } },
    { handle: 'sw', at: { x: x1, y: y2 } },
    { handle: 'rotate', at: { x: x2 + GROUP_KNOB / zoom, y: y1 - GROUP_KNOB / zoom } },
  ];
}

/** The group handle under world point `at`, or null. */
export function groupHandleAt(
  doc: Frozen<Document>,
  ids: readonly string[],
  zoom: number,
  at: Point,
): GroupHandle | null {
  const reach = REACH / zoom;
  for (const { handle, at: p } of groupHandlePoints(doc, ids, zoom)) {
    if (Math.abs(at.x - p.x) <= reach && Math.abs(at.y - p.y) <= reach) return handle;
  }
  return null;
}

/** Whether world point `at` is inside the selection's box (grown by the frame's gap). */
export function insideGroup(
  doc: Frozen<Document>,
  ids: readonly string[],
  zoom: number,
  at: Point,
): boolean {
  const b = groupBox(doc, ids);
  if (!b) return false;
  const p = GROUP_PAD / zoom;
  return (
    at.x >= b.x - p && at.x <= b.x + b.width + p && at.y >= b.y - p && at.y <= b.y + b.height + p
  );
}

/** The cursor over a group handle. */
export function groupCursor(handle: GroupHandle): string {
  if (handle === 'rotate') return 'grab';
  return handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize';
}

/** For a corner drag of `box`: the corner that stays (the opposite one) and the dragged one. */
export function scaleCorners(box: Box, handle: Exclude<GroupHandle, 'rotate'>): [Point, Point] {
  const west = handle.includes('w');
  const north = handle.includes('n');
  const anchor = { x: west ? box.x + box.width : box.x, y: north ? box.y + box.height : box.y };
  const corner = { x: west ? box.x : box.x + box.width, y: north ? box.y : box.y + box.height };
  return [anchor, corner];
}

/**
 * The uniform scale for a corner dragged from `corner` to `pointer` with `anchor` fixed: how far
 * the pointer is from the anchor against how far the corner was, kept in 0.05..20.
 */
export function scaleFactor(anchor: Point, corner: Point, pointer: Point): number {
  const d0 = Math.max(1, Math.hypot(corner.x - anchor.x, corner.y - anchor.y));
  const k = Math.hypot(pointer.x - anchor.x, pointer.y - anchor.y) / d0;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, k));
}

/**
 * The angle (degrees, −180..180) the group turns by for a knob dragged from angle `from` to `to`
 * (radians, around the centre). Shift locks it to 15° steps.
 */
export function groupAngle(from: number, to: number, shift: boolean): number {
  let deg = ((to - from) * 180) / Math.PI;
  if (shift) deg = Math.round(deg / GROUP_ROTATE_STEP) * GROUP_ROTATE_STEP;
  return normalizeAngle(deg);
}

const round = (n: number) => Math.round(n * 100) / 100;

function scaleStyle(target: { fontSize: number }, orig: Frozen<TextStyle>, k: number): void {
  target.fontSize = round(orig.fontSize * k);
}

/**
 * Scales `target` (a copy being edited) from `orig`, the element as the drag started, by `k`
 * around world point `anchor`; `origin` is where its sheet is drawn. Font sizes, widths, padding,
 * ink points and stroke widths all scale. A block keeps its centre's place relative to the
 * anchor, so a turned block stays turned where it was. Attached lines' ends are worked out again
 * by the store from their blocks.
 */
export function scaleElement(
  target: Element,
  orig: Frozen<Element>,
  origin: Point | undefined,
  k: number,
  anchor: Point,
): void {
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  const map = (x: number, y: number): Point => ({
    x: anchor.x + (x + ox - anchor.x) * k - ox,
    y: anchor.y + (y + oy - anchor.y) * k - oy,
  });
  if (target.type === 'shape' && orig.type === 'shape' && isLine(orig)) {
    const a = map(orig.x, orig.y);
    const b = map(orig.x + orig.width, orig.y + orig.height);
    target.x = a.x;
    target.y = a.y;
    target.width = b.x - a.x;
    target.height = b.y - a.y;
    if (orig.bend) target.bend = orig.bend * k;
    if (orig.label && target.label) scaleStyle(target.label.style, orig.label.style, k);
    return;
  }
  if (
    (target.type === 'stroke' || target.type === 'highlight' || target.type === 'tape') &&
    target.type === orig.type
  ) {
    const a = map(orig.x, orig.y);
    target.x = a.x;
    target.y = a.y;
    target.points = (orig.points as readonly (readonly number[])[]).map((p) => [
      (p[0] ?? 0) * k,
      (p[1] ?? 0) * k,
      ...p.slice(2),
    ]) as typeof target.points;
    target.size = orig.size * k;
    return;
  }
  const lb = localBox(orig);
  const c = map(lb.x + lb.width / 2, lb.y + lb.height / 2);
  switch (target.type) {
    case 'shape':
      if (orig.type !== 'shape') return;
      target.width = orig.width * k;
      target.height = orig.height * k;
      if (orig.label && target.label) scaleStyle(target.label.style, orig.label.style, k);
      break;
    case 'sticker':
    case 'image':
      if (orig.type !== target.type) return;
      target.width = orig.width * k;
      target.height = orig.height * k;
      if (target.type === 'image' && orig.type === 'image' && orig.caption && target.caption) {
        scaleStyle(target.caption.style, orig.caption.style, k);
      }
      break;
    case 'text':
      if (orig.type !== 'text') return;
      scaleStyle(target.style, orig.style, k);
      if (!orig.autoWidth) target.width = orig.width * k;
      break;
    case 'note':
      if (orig.type !== 'note') return;
      scaleStyle(target.style, orig.style, k);
      target.width = orig.width * k;
      target.padding = orig.padding * k;
      target.minHeight = orig.minHeight * k;
      break;
    case 'todo':
      if (orig.type !== 'todo') return;
      scaleStyle(target.style, orig.style, k);
      target.width = orig.width * k;
      break;
    case 'table':
      if (orig.type !== 'table') return;
      scaleStyle(target.style, orig.style, k);
      target.colWidths = orig.colWidths.map((w) => w * k);
      break;
    default:
      return;
  }
  const nb = centerOf(localBox(target as Frozen<Element>));
  target.x += c.x - nb.x;
  target.y += c.y - nb.y;
}

/**
 * Turns `target` (a copy being edited) from `orig` by `degrees` around world point `pivot`;
 * `origin` is where its sheet is drawn. A block's centre goes around the pivot and its `rotation`
 * grows by the angle. Lines turn their ends; ink, highlights and tape, which store their own
 * geometry, turn their points.
 */
export function rotateElement(
  target: Element,
  orig: Frozen<Element>,
  origin: Point | undefined,
  degrees: number,
  pivot: Point,
): void {
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  const turn = (x: number, y: number): Point => {
    const q = rotatePoint({ x: x + ox, y: y + oy }, pivot, degrees);
    return { x: q.x - ox, y: q.y - oy };
  };
  if (target.type === 'shape' && orig.type === 'shape' && isLine(orig)) {
    const a = turn(orig.x, orig.y);
    const b = turn(orig.x + orig.width, orig.y + orig.height);
    target.x = a.x;
    target.y = a.y;
    target.width = b.x - a.x;
    target.height = b.y - a.y;
    return;
  }
  if (
    (target.type === 'stroke' || target.type === 'highlight' || target.type === 'tape') &&
    target.type === orig.type
  ) {
    // The origin stays; every point goes around the pivot.
    target.x = orig.x;
    target.y = orig.y;
    target.points = (orig.points as readonly (readonly number[])[]).map((p) => {
      const q = turn(orig.x + (p[0] ?? 0), orig.y + (p[1] ?? 0));
      return [round(q.x - orig.x), round(q.y - orig.y), ...p.slice(2)];
    }) as typeof target.points;
    return;
  }
  const c = centerOf(localBox(orig));
  const nc = turn(c.x, c.y);
  target.x = orig.x + nc.x - c.x;
  target.y = orig.y + nc.y - c.y;
  if (canRotate(orig)) target.rotation = normalizeAngle((orig.rotation || 0) + degrees);
}
