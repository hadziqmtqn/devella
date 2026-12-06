// Handles on a selected element and what dragging them does: resize in the block's own frame,
// move a line's ends, and turn a block around its centre. Pure math on elements; the select tool
// runs it inside a store change. A line's bend handle, and attaching its ends to blocks, are
// dragged by lines/gestures.ts.

import { lineGeometry } from '../lines/route';
import type { Element } from '../model';
import {
  canRotate,
  centerOf,
  isLine,
  localBox,
  normalizeAngle,
  type Origin,
  type Point,
  rotatePoint,
  rotationOf,
  toWorld,
} from '../model/geometry';
import type { Frozen } from '../store';

export type BoxHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
/** A box handle, a line's (or tape's) end, a line's bend, or the rotation knob. */
export type Handle = BoxHandle | 'start' | 'end' | 'bend' | 'rotate';

/** Screen px between a block and its selection outline. */
export const OUTLINE_GAP = 4;
/** Screen px from the outline's top-right corner to the rotation knob, along each axis. */
export const KNOB_OFFSET = 16;
/** Screen px around a handle's centre that still grabs it. */
export const HANDLE_REACH = 7;
/** Smallest width or height a resize leaves, in px. */
export const MIN_SIZE = 12;

const ALL: BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** The handles a single selected element shows. A locked element has none. */
export function handlesOf(el: Frozen<Element>): Handle[] {
  if (el.locked) return [];
  // An S-curve has no bend to drag.
  if (isLine(el)) return el.route === 'smooth' ? ['start', 'end'] : ['start', 'end', 'bend'];
  if (el.type === 'tape') return ['start', 'end'];
  if (el.type === 'stroke' || el.type === 'highlight') return [];
  const box: Handle[] =
    el.type === 'text'
      ? ['nw', 'ne', 'e', 'se', 'sw', 'w']
      : el.type === 'todo' || el.type === 'table'
        ? ['w', 'e']
        : ALL;
  return canRotate(el) ? [...box, 'rotate'] : box;
}

export interface HandleAt {
  handle: Handle;
  /** World coordinates. */
  at: Point;
}

/** Where each handle of `el` is drawn, in world coordinates, at `zoom`. */
export function handlePoints(el: Frozen<Element>, origin: Origin, zoom: number): HandleAt[] {
  const handles = handlesOf(el);
  if (handles.length === 0) return [];
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  if (isLine(el)) {
    const ends: HandleAt[] = [
      { handle: 'start', at: { x: ox + el.x, y: oy + el.y } },
      { handle: 'end', at: { x: ox + el.x + el.width, y: oy + el.y + el.height } },
    ];
    if (!handles.includes('bend')) return ends;
    const bend = lineGeometry(el).handle;
    return [...ends, { handle: 'bend', at: { x: ox + bend.x, y: oy + bend.y } }];
  }
  if (el.type === 'tape') {
    const [a, b] = el.points;
    return [
      { handle: 'start', at: { x: ox + el.x + a[0], y: oy + el.y + a[1] } },
      { handle: 'end', at: { x: ox + el.x + b[0], y: oy + el.y + b[1] } },
    ];
  }
  const lb = localBox(el);
  const pad = OUTLINE_GAP / zoom;
  const x1 = lb.x - pad;
  const y1 = lb.y - pad;
  const x2 = lb.x + lb.width + pad;
  const y2 = lb.y + lb.height + pad;
  const xm = (x1 + x2) / 2;
  const ym = (y1 + y2) / 2;
  const local: Record<Exclude<Handle, 'start' | 'end' | 'bend'>, Point> = {
    nw: { x: x1, y: y1 },
    n: { x: xm, y: y1 },
    ne: { x: x2, y: y1 },
    e: { x: x2, y: ym },
    se: { x: x2, y: y2 },
    s: { x: xm, y: y2 },
    sw: { x: x1, y: y2 },
    w: { x: x1, y: ym },
    rotate: { x: x2 + KNOB_OFFSET / zoom, y: y1 - KNOB_OFFSET / zoom },
  };
  return handles.map((handle) => ({
    handle,
    at: toWorld(el, origin, local[handle as keyof typeof local]),
  }));
}

/** The handle of `el` under world point `at`, or null. */
export function handleAt(
  el: Frozen<Element>,
  origin: Origin,
  zoom: number,
  at: Point,
): Handle | null {
  const reach = HANDLE_REACH / zoom;
  // The knob is checked first: near a small block it can sit close to the corner handle.
  const points = handlePoints(el, origin, zoom).sort(
    (a, b) => Number(b.handle === 'rotate') - Number(a.handle === 'rotate'),
  );
  for (const { handle, at: p } of points) {
    if (Math.abs(at.x - p.x) <= reach && Math.abs(at.y - p.y) <= reach) return handle;
  }
  return null;
}

const DIRECTION: Record<BoxHandle, number> = {
  n: 0,
  ne: 45,
  e: 90,
  se: 135,
  s: 180,
  sw: 225,
  w: 270,
  nw: 315,
};
const RESIZE_CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];

/** The cursor over a handle; resize arrows follow the block's rotation. */
export function cursorFor(handle: Handle, rotation = 0): string {
  if (handle === 'rotate') return 'grab';
  if (handle === 'start' || handle === 'end') return 'crosshair';
  if (handle === 'bend') return 'move';
  const angle = (((DIRECTION[handle] + rotation) % 180) + 180) % 180;
  return RESIZE_CURSORS[Math.round(angle / 45) % 4] as string;
}

/**
 * Snaps the edge (or point) a resize moves. Gets the new x of the moving vertical edge and the new
 * y of the moving horizontal edge, in the parent's coordinates (null for an edge that does not
 * move), and returns them snapped.
 */
export type EdgeSnap = (
  x: number | null,
  y: number | null,
) => { x: number | null; y: number | null };

export interface ResizeOptions {
  /** Shift: a square shape, free proportions for an image, 45° steps for a line. */
  shift: boolean;
  /** Ignored for turned blocks: snapping is off while they resize (as the spec says). */
  snap?: EdgeSnap;
}

/**
 * Resizes `target` (a copy being edited) from `orig`, the element as the drag started, for a
 * drag of `handle` by `dx`, `dy` in the parent's coordinates. A turned block resizes in its own
 * frame and the side opposite the handle stays where it is on screen.
 */
export function applyResize(
  target: Element,
  orig: Frozen<Element>,
  handle: Handle,
  dx: number,
  dy: number,
  options: ResizeOptions,
): void {
  if (handle === 'rotate' || handle === 'bend') return;
  if (handle === 'start' || handle === 'end') {
    moveEnd(target, orig, handle, dx, dy, options);
    return;
  }
  const r = rotationOf(orig);
  if (!r) {
    resizeBox(target, orig, handle, dx, dy, options);
    return;
  }
  const local = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -r);
  resizeBox(target, orig, handle, local.x, local.y, { shift: options.shift });
  // The box grew around its old centre in its own frame; turning happens around the new centre,
  // so shift the block to keep the opposite side in place.
  const before = centerOf(localBox(orig));
  const after = centerOf(localBox(target));
  const v = { x: after.x - before.x, y: after.y - before.y };
  const turned = rotatePoint(v, { x: 0, y: 0 }, r);
  target.x += turned.x - v.x;
  target.y += turned.y - v.y;
}

function moveEnd(
  target: Element,
  orig: Frozen<Element>,
  handle: 'start' | 'end',
  dx: number,
  dy: number,
  { shift, snap }: ResizeOptions,
): void {
  let start: Point;
  let end: Point;
  if (orig.type === 'tape') {
    const [a, b] = orig.points;
    start = { x: orig.x + a[0], y: orig.y + a[1] };
    end = { x: orig.x + b[0], y: orig.y + b[1] };
  } else if (orig.type === 'shape') {
    start = { x: orig.x, y: orig.y };
    end = { x: orig.x + orig.width, y: orig.y + orig.height };
  } else {
    return;
  }
  const fixed = handle === 'start' ? end : start;
  let moved =
    handle === 'start' ? { x: start.x + dx, y: start.y + dy } : { x: end.x + dx, y: end.y + dy };
  if (shift) {
    // Lines turn in 45° steps around the end that stays, tape in 15° steps.
    const step = orig.type === 'tape' ? Math.PI / 12 : Math.PI / 4;
    const vx = moved.x - fixed.x;
    const vy = moved.y - fixed.y;
    const angle = Math.round(Math.atan2(vy, vx) / step) * step;
    const len = Math.hypot(vx, vy);
    moved = { x: fixed.x + Math.cos(angle) * len, y: fixed.y + Math.sin(angle) * len };
  } else if (snap) {
    const s = snap(moved.x, moved.y);
    moved = { x: s.x ?? moved.x, y: s.y ?? moved.y };
  }
  const [a, b] = handle === 'start' ? [moved, fixed] : [fixed, moved];
  if (target.type === 'tape') {
    if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_SIZE) return; // never shorter than a small scrap
    target.x = a.x;
    target.y = a.y;
    target.points = [
      [0, 0],
      [b.x - a.x, b.y - a.y],
    ];
  } else if (target.type === 'shape') {
    target.x = a.x;
    target.y = a.y;
    target.width = b.x - a.x;
    target.height = b.y - a.y;
    // The dragged end lets go of the block it was attached to.
    if (handle === 'start') delete target.startBinding;
    else delete target.endBinding;
  }
}

function resizeBox(
  target: Element,
  orig: Frozen<Element>,
  handle: BoxHandle,
  dx: number,
  dy: number,
  { shift, snap }: ResizeOptions,
): void {
  const ob = localBox(orig);
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');
  const corner = handle.length === 2;
  let x1 = ob.x;
  let y1 = ob.y;
  let x2 = ob.x + ob.width;
  let y2 = ob.y + ob.height;
  if (west) x1 = Math.min(ob.x + dx, x2 - MIN_SIZE);
  if (east) x2 = Math.max(x2 + dx, x1 + MIN_SIZE);
  if (north) y1 = Math.min(ob.y + dy, y2 - MIN_SIZE);
  if (south) y2 = Math.max(y2 + dy, y1 + MIN_SIZE);
  // A text corner scales the font, which has no edge to line up.
  if (snap && !(orig.type === 'text' && corner)) {
    const s = snap(west ? x1 : east ? x2 : null, north ? y1 : south ? y2 : null);
    if (s.x !== null && west) x1 = Math.min(s.x, x2 - MIN_SIZE);
    if (s.x !== null && east) x2 = Math.max(s.x, x1 + MIN_SIZE);
    if (s.y !== null && north) y1 = Math.min(s.y, y2 - MIN_SIZE);
    if (s.y !== null && south) y2 = Math.max(s.y, y1 + MIN_SIZE);
  }
  const right = ob.x + ob.width;
  const bottom = ob.y + ob.height;

  switch (target.type) {
    case 'text': {
      if (orig.type !== 'text') return;
      if (corner) {
        const k = Math.max(0.1, (x2 - x1) / Math.max(1, ob.width));
        target.style.fontSize = Math.min(
          240,
          Math.max(8, Math.round(orig.style.fontSize * k * 2) / 2),
        );
        const scale = target.style.fontSize / orig.style.fontSize;
        target.width = Math.max(20, orig.width * scale);
        const nb = localBox(target);
        target.x = west ? right - nb.width : ob.x;
        target.y = north ? bottom - nb.height : ob.y;
      } else {
        target.autoWidth = false;
        target.x = x1;
        target.width = x2 - x1;
      }
      return;
    }
    case 'todo':
      target.width = Math.max(180, x2 - x1);
      target.x = west ? right - target.width : ob.x;
      return;
    case 'table': {
      if (orig.type !== 'table') return;
      const k = (x2 - x1) / Math.max(1, ob.width);
      target.colWidths = orig.colWidths.map((w) => Math.max(40, Math.round(w * k)));
      const width = target.colWidths.reduce((sum, w) => sum + w, 0);
      target.x = west ? right - width : ob.x;
      return;
    }
    case 'image':
    case 'sticker': {
      if (orig.type !== 'image' && orig.type !== 'sticker') return;
      // Pictures and stickers keep their proportions; Shift stretches a picture. A picture's
      // caption sits under it and does not scale.
      const pw = Math.max(1, orig.width);
      const ph = Math.max(1, orig.height);
      const caption = ob.height - orig.height;
      const kx = (x2 - x1) / pw;
      const ky = (y2 - y1 - caption) / ph;
      let width: number;
      let height: number;
      if (shift && target.type === 'image') {
        width = west || east ? pw * kx : pw;
        height = north || south ? ph * ky : ph;
      } else {
        const k = corner ? Math.max(kx, ky) : west || east ? kx : ky;
        width = pw * k;
        height = ph * k;
      }
      target.width = Math.max(MIN_SIZE, width);
      target.height = Math.max(MIN_SIZE, height);
      target.x = west
        ? right - target.width
        : north || south
          ? ob.x + (pw - target.width) / 2
          : ob.x;
      target.y = north
        ? bottom - caption - target.height
        : west || east
          ? ob.y + (ph - target.height) / 2
          : ob.y;
      return;
    }
    case 'note':
      target.x = x1;
      target.y = y1;
      target.width = x2 - x1;
      target.minHeight = y2 - y1;
      return;
    case 'shape': {
      if (shift && corner) {
        // Shift keeps a shape square, as the prototype.
        const m = Math.max(x2 - x1, y2 - y1);
        if (west) x1 = x2 - m;
        else x2 = x1 + m;
        if (north) y1 = y2 - m;
        else y2 = y1 + m;
      }
      target.x = x1;
      target.y = y1;
      target.width = x2 - x1;
      target.height = y2 - y1;
      return;
    }
    default:
      return;
  }
}

/** Degrees the rotation knob pulls towards straight angles from, as the spec. */
export const STRAIGHT_PULL = 4;
/** Shift turns in steps of this many degrees. */
export const ROTATE_STEP = 15;

/**
 * The rotation for a knob dragged from angle `from` to `to` (radians, around the block's centre)
 * on a block that was at `start` degrees: within 4° of 0, 90, 180 or 270 it pulls to it, Shift
 * locks it to 15° steps. Kept in −180..180.
 */
export function rotateTo(start: number, from: number, to: number, shift: boolean): number {
  let r = start + ((to - from) * 180) / Math.PI;
  if (shift) {
    r = Math.round(r / ROTATE_STEP) * ROTATE_STEP;
  } else {
    const straight = Math.round(r / 90) * 90;
    if (Math.abs(r - straight) < STRAIGHT_PULL) r = straight;
  }
  return normalizeAngle(r);
}
