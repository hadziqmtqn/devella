// What the tool strip holds for each tool (spec, "Strip alat"): for the pen, highlighter and washi
// tape, every colour as one tap, up to three recent custom colours, the colour picker and the
// thickness as a number chip that opens a px slider (tape: also its pattern and recall cover);
// then ⋯. Shapes, lines and arrows get
// their outline colours the same way (they have no thickness). The text, sticky note, to-do and
// table tools get their quick settings as chips (blocks.ts). Pure: builds bar entries.

import type { Editor } from '../../api';
import { INK_SWATCHES, TAPE_SWATCHES } from '../../color';
import {
  type DrawingChange,
  type DrawingTool,
  isDrawingTool,
  TAPE_PATTERNS,
  THICKNESS,
} from '../../drawing/settings';
import type { Translate } from '../../i18n';
import type { LineKind } from '../../lines/commands';
import { HIGHLIGHTS } from '../../richtext/highlights';
import type { BoxShapeKind } from '../../shapes/paths';
import type { ToolId } from '../../tools';
import { choiceChip, colorName, thicknessChip, toggle } from '../bubble/contents/chips';
import { type BarEntry, joinGroups } from '../bubble/model';
import { isStyleTool, type StyleTool } from '../props/scope';
import { toolScope } from '../props/tool';
import { blockStripGroups } from './blocks';
import type { RecentColors } from './recent';

/** The tools with a strip: every tool whose defaults the panel shows. */
export type StripTool = StyleTool;

interface StripSpec {
  /** The recent colours list. */
  list: string;
  colors: readonly string[];
  /** The tool's thickness quick choices (the right-click menu's), px. */
  sizes?: readonly number[];
}

const SPECS: Readonly<Record<DrawingTool, StripSpec>> = {
  pen: { list: 'pen', colors: INK_SWATCHES, sizes: THICKNESS.pen.quick },
  highlighter: {
    list: 'highlighter',
    colors: Object.values(HIGHLIGHTS),
    sizes: THICKNESS.highlighter.quick,
  },
  washi: { list: 'washi', colors: TAPE_SWATCHES, sizes: THICKNESS.washi.quick },
};
const OUTLINE: StripSpec = { list: 'stroke', colors: INK_SWATCHES };

const THICKNESS_NAMES = {
  pen: 'panel.penThickness',
  highlighter: 'panel.markerThickness',
  washi: 'panel.tapeWidth',
} as const;

/** Whether `tool` has a strip. */
export function isStripTool(tool: unknown): tool is StripTool {
  return isStyleTool(tool);
}

/** The swatches, recent list and thickness steps of `tool`'s strip (a colour strip's). */
export function stripSpec(tool: DrawingTool | BoxShapeKind | LineKind): StripSpec {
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

// `setTool`'s overloads take each tool's own options; the strip only sets a shape's outline. Not
// once another tool is picked, which this would undo (props/tool.ts).
type SetTool = (tool: string, options: { stroke: string }) => void;

/** The strip's entries for `context.tool`. */
export function stripEntries(context: StripContext): BarEntry[] {
  const { editor, t, tool, changed, more } = context;
  const tail: BarEntry[] = [
    { kind: 'button', id: 'more', label: t('bubble.more'), face: { icon: 'more' }, run: more },
  ];
  if (tool === 'text' || tool === 'note' || tool === 'todo' || tool === 'table') {
    return joinGroups([...blockStripGroups(toolScope({ editor, t, tool, changed })), tail]);
  }
  return joinGroups([...colorStripGroups({ ...context, tool }), tail]);
}

// Pen, highlighter, washi tape, shapes and lines: their colours one tap away.
function colorStripGroups(
  context: StripContext & { tool: DrawingTool | BoxShapeKind | LineKind },
): BarEntry[][] {
  const { editor, t, tool, recent, changed } = context;
  const spec = stripSpec(tool);
  const drawing = isDrawingTool(tool) ? editor.getDrawingDefaults(tool) : null;
  const current = drawing
    ? drawing.color
    : ((editor.getToolOptions(tool as ToolId) as { stroke?: string } | null)?.stroke ?? 'auto');
  // Another tool was picked meanwhile. A drawing tool's settings are kept without picking it.
  const late = () => !isDrawingTool(tool) && editor.getTool() !== tool;
  const set = (change: DrawingChange) => {
    if (late()) return;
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
      if (late()) return;
      recent.add(spec.list, color, spec.colors);
      set({ color });
    },
  });
  // The thickness as a number chip that opens the px slider (prototype's strip).
  const sizes: BarEntry[] =
    drawing && isDrawingTool(tool)
      ? [
          thicknessChip(
            { editor, t, ids: [], elements: [] },
            tool,
            t(tool === 'washi' ? 'menu.width' : 'bubble.thickness'),
            t(THICKNESS_NAMES[tool]),
            drawing.size,
            (size) => set({ size }),
          ),
        ]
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
              face: { icon: `pattern-${pattern}` as const },
            })),
            drawing.pattern,
            (pattern) => set({ pattern }),
          ),
          toggle('cover', t('bubble.cover'), { icon: 'cover' }, drawing.cover === true, () =>
            set({ cover: !drawing.cover }),
          ),
        ]
      : [];
  return [colors, custom, sizes, tape];
}
