// Pen and highlighter strokes: Colour and Thickness. The choices are the tool strip's one-tap
// colours and thickness steps for the tool that drew the strokes, so the section shows only when
// every selected block is a pen stroke, or every one is a highlighter stroke (the two tools have
// different colours and sizes). A choice restyles the unlocked strokes in one undo step.

import { HIGHLIGHTS } from '../../../richtext/highlights';
import type { Frozen } from '../../../store';
import { colorName } from '../../bubble/contents/chips';
import { stripSpec } from '../../strip/model';
import type { MenuContext, MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { type Choice, choices, shared } from './common';

type InkTool = 'pen' | 'highlighter';

interface Inked {
  readonly id: string;
  readonly locked: boolean;
  readonly color: string;
  readonly size: number;
}

/** The tool that drew every selected block, or null when they are not all strokes of one tool. */
function inkTool(context: MenuContext): InkTool | null {
  const { elements } = context;
  if (elements.length === 0) return null;
  if (elements.every((el) => el.type === 'stroke')) return 'pen';
  if (elements.every((el) => el.type === 'highlight')) return 'highlighter';
  return null;
}

const lower = (color: string) => color.toLowerCase();

/** The highlighter colour's name, for its label. */
function highlightName(color: string): keyof typeof HIGHLIGHTS | undefined {
  return (Object.keys(HIGHLIGHTS) as (keyof typeof HIGHLIGHTS)[]).find(
    (name) => lower(HIGHLIGHTS[name]) === lower(color),
  );
}

function colorChoices(context: MenuContext, tool: InkTool): Choice<string>[] {
  const { t } = context;
  return stripSpec(tool).colors.map((color) => {
    const name = tool === 'highlighter' ? highlightName(color) : undefined;
    return {
      value: lower(color),
      label: name ? t(`menu.highlight.${name}`) : colorName(t, color),
      // `auto` is the ink of the text around it: dark on paper, light on a dark canvas.
      swatch: color === 'auto' ? 'currentColor' : color,
    };
  });
}

export const inkSections: readonly MenuSection[] = [
  {
    id: 'ink',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const tool = inkTool(context);
      if (!tool) return null;
      const { editor, t } = context;
      const strokes = context.elements as readonly Frozen<Inked>[];
      const unlocked = strokes.filter((el) => !el.locked).map((el) => el.id);
      const disabled = unlocked.length === 0;
      const sizes = stripSpec(tool).sizes ?? {};
      const size = shared(strokes.map((el) => el.size));
      const color: MenuItem = {
        id: 'ink-color',
        label: t('menu.color'),
        disabled,
        submenu: choices(
          'ink-color',
          colorChoices(context, tool),
          shared(strokes.map((el) => lower(el.color))),
          (value) => editor.setDrawingStyle({ color: value }, unlocked),
        ),
      };
      const thickness: MenuItem = {
        id: 'ink-size',
        label: t('menu.thickness'),
        disabled,
        submenu: choices(
          'ink-size',
          Object.keys(sizes).map((step) => ({
            value: step,
            label: t('bubble.sizeStep', { size: step }),
          })),
          Object.keys(sizes).find((step) => sizes[step] === size),
          (step) => editor.setDrawingStyle({ size: sizes[step] }, unlocked),
        ),
      };
      return [color, thickness];
    },
  },
];
