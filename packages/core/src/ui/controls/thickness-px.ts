// The thickness of the pen and highlighter and the width of washi tape as a px stepper's range
// (prototype `thickStepper`): kept to the tool's range and rounded to its step; − and + move by 1
// (the pen's half-px step doubled). Pure.

import { type DrawingTool, THICKNESS } from '../../drawing/settings';
import { formatFontPx, type PxRange } from './font-px';

const ranges = new Map<DrawingTool, PxRange>();

/** `value` kept to `tool`'s range and rounded to its step; null when it is not a number. */
export function clampThickness(tool: DrawingTool, value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const { min, max, step } = THICKNESS[tool];
  const kept = Math.min(max, Math.max(min, value));
  return Math.min(max, Math.max(min, Math.round(kept / step) * step));
}

/** The px stepper range of `tool`'s thickness. */
export function thicknessRange(tool: DrawingTool): PxRange {
  let range = ranges.get(tool);
  if (range) return range;
  const { min, max, step, initial } = THICKNESS[tool];
  const press = step < 1 ? step * 2 : step;
  range = Object.freeze({
    min,
    max,
    sliderMax: max,
    fallback: initial,
    sliderStep: step,
    clamp: (value: number) => clampThickness(tool, value),
    step: (value: number, direction: 1 | -1) =>
      clampThickness(tool, value + direction * press) ?? value,
    format: formatFontPx,
    gesture: `${tool}-px`,
  });
  ranges.set(tool, range);
  return range;
}
