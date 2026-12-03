// Alignment guides: while a block moves or is resized, its edges and centre snap to the edges and
// centres of other blocks and of sheets (and a sheet's margin lines), and a guide shows what lined
// up. Pure math on world boxes, so it is tested without a DOM.

import type { Box } from '../model/geometry';

/** Snap distance in screen px; divide by the zoom for world units. */
export const SNAP_PX = 6;
/** A sheet also snaps at this distance inside each edge, as the prototype's margins. */
export const SHEET_MARGIN = 64;

export type Axis = 'x' | 'y';

/** Something to line up with: another block's world box, or a sheet. */
export interface SnapTarget extends Box {
  sheet?: boolean;
}

/** The lines a target offers on one axis: its two edges and centre (and margins for a sheet). */
export function linesOf(target: SnapTarget, axis: Axis): number[] {
  const start = axis === 'x' ? target.x : target.y;
  const size = axis === 'x' ? target.width : target.height;
  const lines = [start, start + size / 2, start + size];
  if (target.sheet) lines.push(start + SHEET_MARGIN, start + size - SHEET_MARGIN);
  return lines;
}

/** A snap on one axis: move by `d` to put a value on target line `value`. */
export interface Alignment {
  axis: Axis;
  d: number;
  value: number;
}

/** The closest line within `threshold` of any of `values`, or null. */
export function bestAlign(
  values: readonly number[],
  targets: readonly SnapTarget[],
  axis: Axis,
  threshold: number,
): Alignment | null {
  let best: Alignment | null = null;
  for (const target of targets) {
    for (const line of linesOf(target, axis)) {
      for (const value of values) {
        const d = line - value;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d))) {
          best = { axis, d, value: line };
        }
      }
    }
  }
  return best;
}

/** Left, centre and right (or top, middle and bottom) of a box. */
export function edgesOf(box: Box, axis: Axis): number[] {
  const start = axis === 'x' ? box.x : box.y;
  const size = axis === 'x' ? box.width : box.height;
  return [start, start + size / 2, start + size];
}

/** How a moving box snaps: the best alignment on each axis (either may be null). */
export function snapBox(
  box: Box,
  targets: readonly SnapTarget[],
  threshold: number,
): { x: Alignment | null; y: Alignment | null } {
  return {
    x: bestAlign(edgesOf(box, 'x'), targets, 'x', threshold),
    y: bestAlign(edgesOf(box, 'y'), targets, 'y', threshold),
  };
}

/**
 * A guide line: on axis `x` a vertical line at x = `at` from y = `from` to `to` (on `y`, a
 * horizontal one). `marks` are where the boxes that line up meet it, drawn as small crosses.
 */
export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
  marks: number[];
}

/**
 * Guides for `box` after it snapped: one per alignment, through the box and every target that
 * has a line there.
 */
export function guidesFor(
  box: Box,
  targets: readonly SnapTarget[],
  alignments: readonly (Alignment | null)[],
  epsilon = 0.5,
): Guide[] {
  const guides: Guide[] = [];
  for (const a of alignments) {
    if (!a) continue;
    const boxes: Box[] = [box];
    for (const t of targets) {
      if (linesOf(t, a.axis).some((line) => Math.abs(line - a.value) < epsilon)) boxes.push(t);
    }
    const marks: number[] = [];
    for (const b of boxes) {
      const start = a.axis === 'x' ? b.y : b.x;
      const end = start + (a.axis === 'x' ? b.height : b.width);
      marks.push(start, end);
    }
    guides.push({
      axis: a.axis,
      at: a.value,
      from: Math.min(...marks),
      to: Math.max(...marks),
      marks: [...new Set(marks)],
    });
  }
  return guides;
}
