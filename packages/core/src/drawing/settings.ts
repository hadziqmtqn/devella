// What the drawing tools (pen, highlighter, washi tape) put down next: colour, thickness and, for
// tape, pattern and recall cover. The tool strip shows and keeps them; the pen and highlighter
// (ink/draw-tool.ts) and washi tape (tape/tool.ts) draw with them. Pure: values of the wrong type
// are ignored.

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

/**
 * The thickness (tape: width) the UI offers for a drawing tool, px (prototype `THICK`): a slider
 * from `min` to `max` in `step`s, the default for new strokes, and the right-click menu's quick
 * choices. The document keeps any size; old strokes keep theirs.
 */
export interface ThicknessRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly initial: number;
  readonly quick: readonly number[];
}

export const THICKNESS: Readonly<Record<DrawingTool, ThicknessRange>> = Object.freeze({
  pen: Object.freeze({ min: 1, max: 24, step: 0.5, initial: 3.5, quick: [1, 2, 3.5, 5, 8, 12] }),
  highlighter: Object.freeze({
    min: 4,
    max: 60,
    step: 1,
    initial: 18,
    quick: [10, 14, 18, 26, 36, 48],
  }),
  washi: Object.freeze({ min: 10, max: 60, step: 1, initial: 26, quick: [18, 26, 36, 48] }),
});

export const TAPE_PATTERNS: readonly TapePattern[] = Object.freeze([
  'plain',
  'stripes',
  'dots',
  'grid',
]);

export const DEFAULT_DRAWING: Readonly<Record<DrawingTool, Readonly<DrawingSettings>>> =
  Object.freeze({
    pen: Object.freeze({ color: 'auto', size: THICKNESS.pen.initial }),
    highlighter: Object.freeze({ color: HIGHLIGHT_YELLOW, size: THICKNESS.highlighter.initial }),
    washi: Object.freeze({
      color: '#f4b6c6',
      size: THICKNESS.washi.initial,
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
