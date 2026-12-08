// What the tool strip holds for each tool (spec, "Strip alat"): for the pen, highlighter and washi
// tape, every colour as one tap, up to three recent custom colours, the colour picker and the
// thickness steps (tape: also its pattern and recall cover); then ⋯. Shapes, lines and arrows get
// their outline colours the same way (they have no thickness). Pure: builds bar entries.

import type { Editor } from '../../api';
import { INK_SWATCHES, TAPE_SWATCHES } from '../../color';
import {
  type DrawingChange,
  type DrawingTool,
  isDrawingTool,
  MARKER_SIZES,
  PEN_SIZES,
  TAPE_PATTERNS,
  TAPE_SIZES,
} from '../../drawing/settings';
import type { Translate } from '../../i18n';
import type { LineKind } from '../../lines/commands';
import { HIGHLIGHTS } from '../../richtext/highlights';
import { isBoxShapeKind } from '../../shapes/geometry';
import type { BoxShapeKind } from '../../shapes/paths';
import type { ToolId } from '../../tools';
import { barHeight, choiceChip, colorName, toggle } from '../bubble/contents/chips';
import { type BarEntry, joinGroups } from '../bubble/model';
import type { RecentColors } from './recent';

/** The tools with a strip. */
export type StripTool = DrawingTool | BoxShapeKind | LineKind;

interface StripSpec {
  /** The recent colours list. */
  list: string;
  colors: readonly string[];
  sizes?: Readonly<Record<string, number>>;
}

const SPECS: Readonly<Record<DrawingTool, StripSpec>> = {
  pen: { list: 'pen', colors: INK_SWATCHES, sizes: PEN_SIZES },
  highlighter: { list: 'highlighter', colors: Object.values(HIGHLIGHTS), sizes: MARKER_SIZES },
  washi: { list: 'washi', colors: TAPE_SWATCHES, sizes: TAPE_SIZES },
};
const OUTLINE: StripSpec = { list: 'stroke', colors: INK_SWATCHES };

/** Whether `tool` has a strip. */
export function isStripTool(tool: unknown): tool is StripTool {
  return isDrawingTool(tool) || isBoxShapeKind(tool) || tool === 'line' || tool === 'arrow';
}

/** The swatches, recent list and thickness steps of `tool`'s strip. */
export function stripSpec(tool: StripTool): StripSpec {
  return isDrawingTool(tool) ? SPECS[tool] : OUTLINE;
}

export interface StripContext {
  readonly editor: Editor;
  readonly t: Translate;
  readonly tool: StripTool;
  readonly recent: RecentColors;
  /** A setting changed: draw the strip again. */
  changed(): void;
  /** ⋯: the full settings panel. */
  more(): void;
}

/** The picker's colour when the one in use is not a hex colour (the prototype's). */
const PICKER_DEFAULT = '#9b7bff';

const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// `setTool`'s overloads take each tool's own options; the strip only sets a shape's outline.
type SetTool = (tool: string, options: { stroke: string }) => void;

/** The strip's entries for `context.tool`. */
export function stripEntries(context: StripContext): BarEntry[] {
  const { editor, t, tool, recent, changed, more } = context;
  const spec = stripSpec(tool);
  const drawing = isDrawingTool(tool) ? editor.getDrawingDefaults(tool) : null;
  const current = drawing
    ? drawing.color
    : ((editor.getToolOptions(tool as ToolId) as { stroke?: string } | null)?.stroke ?? 'auto');
  const set = (change: DrawingChange) => {
    if (isDrawingTool(tool)) editor.setDrawingDefaults(tool, change);
    else if (change.color) (editor.setTool as SetTool)(tool, { stroke: change.color });
    changed();
  };
  const swatch = (id: string, label: string, color: string) =>
    toggle(id, label, { color }, sameColor(color, current), () => set({ color }));

  const colors = spec.colors.map((color) => swatch(`color-${color}`, colorName(t, color), color));
  const custom: BarEntry[] = recent
    .get(spec.list, spec.colors)
    .map((color) => swatch(`recent-${color}`, t('strip.recent', { color }), color));
  custom.push({
    kind: 'picker',
    id: 'picker',
    label: t('strip.custom'),
    value: /^#[0-9a-f]{6}$/i.test(current) ? current.toLowerCase() : PICKER_DEFAULT,
    pick: (color) => {
      recent.add(spec.list, color, spec.colors);
      set({ color });
    },
  });
  const sizes = spec.sizes
    ? Object.entries(spec.sizes).map(([name, size], i) =>
        toggle(
          `size-${name}`,
          t('bubble.thicknessStep', { size: name }),
          { bar: barHeight(i) },
          drawing?.size === size,
          () => set({ size }),
        ),
      )
    : [];
  const tape: BarEntry[] =
    tool === 'washi' && drawing
      ? [
          choiceChip(
            'pattern',
            t('bubble.pattern'),
            TAPE_PATTERNS.map((pattern) => ({
              value: pattern,
              label: t(`bubble.pattern.${pattern}`),
              face: { text: t(`bubble.pattern.${pattern}`) },
            })),
            drawing.pattern,
            (pattern) => set({ pattern }),
          ),
          toggle('cover', t('bubble.cover'), { icon: 'cover' }, drawing.cover === true, () =>
            set({ cover: !drawing.cover }),
          ),
        ]
      : [];
  const tail: BarEntry[] = [
    { kind: 'button', id: 'more', label: t('bubble.more'), face: { icon: 'more' }, run: more },
  ];
  return joinGroups([colors, custom, sizes, tape, tail]);
}
