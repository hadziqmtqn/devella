// What the drawing tools (pen, highlighter, washi tape) put down next: colour, thickness and, for
// tape, pattern and recall cover. The tools themselves come with #28 (pen, highlighter) and #35
// (washi tape); the settings already exist so the tool strip can show and keep them, and those
// tools read them from here. Pure: values of the wrong type are ignored.

import type { TapeElement } from '../model/types';
import { HIGHLIGHT_YELLOW } from '../richtext/highlights';

/** The tools that draw freehand or lay tape. */
export type DrawingTool = 'pen' | 'highlighter' | 'washi';

export type TapePattern = TapeElement['pattern'];

/** Settings of one drawing tool. `pattern` and `cover` are washi tape's. */
export interface DrawingSettings {
  /** Hex, or 'auto' for the pen (dark on paper, light on a dark canvas). */
  color: string;
  /** Thickness, px. */
  size: number;
  pattern?: TapePattern;
  /** Recall cover: the tape hides what is under it until tapped. */
  cover?: boolean;
}

/** What `setDrawingDefaults` changes. */
export type DrawingChange = Partial<DrawingSettings>;

/** The thickness steps the UI offers, px. */
export const PEN_SIZES: Readonly<Record<'S' | 'M' | 'L' | 'XL', number>> = Object.freeze({
  S: 2,
  M: 3.5,
  L: 6,
  XL: 10,
});
export const MARKER_SIZES: Readonly<Record<'S' | 'M' | 'L' | 'XL', number>> = Object.freeze({
  S: 12,
  M: 18,
  L: 26,
  XL: 36,
});
export const TAPE_SIZES: Readonly<Record<'S' | 'M' | 'L', number>> = Object.freeze({
  S: 18,
  M: 26,
  L: 36,
});

export const TAPE_PATTERNS: readonly TapePattern[] = Object.freeze([
  'plain',
  'stripes',
  'dots',
  'grid',
]);

export const DEFAULT_DRAWING: Readonly<Record<DrawingTool, Readonly<DrawingSettings>>> =
  Object.freeze({
    pen: Object.freeze({ color: 'auto', size: PEN_SIZES.M }),
    highlighter: Object.freeze({ color: HIGHLIGHT_YELLOW, size: MARKER_SIZES.M }),
    washi: Object.freeze({
      color: '#f4b6c6',
      size: TAPE_SIZES.M,
      pattern: 'plain' as TapePattern,
      cover: false,
    }),
  });

const DRAWING_TOOLS: readonly unknown[] = ['pen', 'highlighter', 'washi'];

export function isDrawingTool(tool: unknown): tool is DrawingTool {
  return DRAWING_TOOLS.includes(tool);
}

/** `base` with the valid fields of `change` applied; pattern and cover only for tape. */
export function drawingSettings(
  tool: DrawingTool,
  base: Readonly<DrawingSettings>,
  change: DrawingChange,
): Readonly<DrawingSettings> {
  const next: DrawingSettings = { ...base };
  if (typeof change.color === 'string' && change.color.trim() !== '') next.color = change.color;
  const size = change.size;
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) {
    next.size = Math.min(200, size);
  }
  if (tool === 'washi') {
    if (TAPE_PATTERNS.includes(change.pattern as TapePattern)) next.pattern = change.pattern;
    if (typeof change.cover === 'boolean') next.cover = change.cover;
  }
  return Object.freeze(next);
}

/** The settings of each drawing tool, kept for the next time it draws. */
export class DrawingDefaults {
  readonly #settings = new Map<DrawingTool, Readonly<DrawingSettings>>();

  get(tool: DrawingTool): Readonly<DrawingSettings> {
    return this.#settings.get(tool) ?? DEFAULT_DRAWING[tool];
  }

  set(tool: DrawingTool, change: DrawingChange): Readonly<DrawingSettings> {
    const next = drawingSettings(tool, this.get(tool), change ?? {});
    this.#settings.set(tool, next);
    return next;
  }
}
