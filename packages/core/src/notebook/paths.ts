// Path data for the notebook layouts: lines on whole pixels (so 1 px lines stay crisp), rounded
// boxes, and runs of writing lines. Strings only, without a DOM.

import { num } from '../render/svg';
import type { RuleRegion } from '../ruled/rules';

/** Where a 1 px line near `y` is drawn: half a pixel below a whole pixel. */
export const crisp = (y: number): number => Math.round(y) + 0.5;

/** A horizontal line from `x1` to `x2` at `y`. */
export const hLine = (x1: number, x2: number, y: number): string =>
  `M${num(x1)} ${num(crisp(y))}H${num(x2)}`;

/** A vertical line at `x` from `y1` to `y2`. */
export const vLine = (x: number, y1: number, y2: number): string =>
  `M${num(crisp(x))} ${num(y1)}V${num(y2)}`;

/** A box with corners rounded by `r`. */
export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M${num(x + r)} ${num(y)}H${num(x + w - r)}Q${num(x + w)} ${num(y)} ${num(x + w)} ${num(y + r)}` +
    `V${num(y + h - r)}Q${num(x + w)} ${num(y + h)} ${num(x + w - r)} ${num(y + h)}` +
    `H${num(x + r)}Q${num(x)} ${num(y + h)} ${num(x)} ${num(y + h - r)}` +
    `V${num(y + r)}Q${num(x)} ${num(y)} ${num(x + r)} ${num(y)}Z`
  );
}

/**
 * Writing lines in the box `x1`–`x2`, `y1`–`y2`: one every `step` px below `y1`, the last at
 * least 6 px above `y2`. Returns the region text snaps to there (null when no line fits) and its
 * path. `step` is a whole number, so every line falls on a whole pixel like the first.
 */
export function writingLines(
  box: { x1: number; x2: number; y1: number; y2: number },
  step: number,
  left: number,
  lineFrom: number = box.x1,
  lineTo: number = box.x2,
): { region: RuleRegion | null; d: string } {
  let d = '';
  let count = 0;
  for (let y = box.y1 + step; y <= box.y2 - 6; y += step) {
    d += hLine(lineFrom, lineTo, y);
    count += 1;
  }
  if (count === 0) return { region: null, d };
  const first = crisp(box.y1 + step);
  return {
    region: { ...box, spacing: step, first, last: first + (count - 1) * step, left },
    d,
  };
}

/** A region of one writing line at `y` (a title or date line). */
export function oneLine(
  box: { x1: number; x2: number; y1: number; y2: number },
  y: number,
  spacing: number,
  left: number,
): RuleRegion {
  return { ...box, spacing, first: crisp(y), last: crisp(y), left };
}
