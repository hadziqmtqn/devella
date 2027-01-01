// Shapes and lines: Edit label; Change shape (or, for lines, Convert to a line or an arrow);
// Stroke style; Sloppiness; Line shape; Edges; Fill style. Style items apply to every selected
// shape or line; a menu for a mix of shapes, lines and other blocks has none.

import type { LineKind } from '../../../lines/commands';
import { lineKindOf } from '../../../lines/heads';
import type { LineRoute, ShapeElement } from '../../../model';
import { isLine } from '../../../model/geometry';
import type { BoxShapeKind, FillStyle } from '../../../shapes/paths';
import type { Frozen } from '../../../store';
import type { MenuContext, MenuEntry } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { choices, shared, targetIds } from './common';

type Dash = NonNullable<ShapeElement['strokeDash']>;

function shapesOf(
  context: MenuContext,
): { boxes: Frozen<ShapeElement>[]; lines: Frozen<ShapeElement>[] } | null {
  const shapes = context.elements.filter((el): el is Frozen<ShapeElement> => el.type === 'shape');
  if (shapes.length === 0 || shapes.length !== context.elements.length) return null;
  return { boxes: shapes.filter((el) => !isLine(el)), lines: shapes.filter((el) => isLine(el)) };
}

export const shapeSections: readonly MenuSection[] = [
  {
    id: 'shape',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const found = shapesOf(context);
      if (!found) return null;
      const { editor, t, event } = context;
      const { boxes, lines } = found;
      const ids = targetIds(event);
      const all = [...boxes, ...lines];
      // Shapes and lines take the same style changes through their own commands.
      const style = (change: { strokeDash?: Dash; strokeStyle?: 'neat' | 'hand' }) => {
        if (boxes.length > 0) editor.updateShapes(change, ids);
        if (lines.length > 0) editor.updateLines(change, ids);
      };
      const out: MenuEntry[] = [];
      const only = all.length === 1 ? all[0] : undefined;
      if (only) {
        out.push({
          id: 'edit-label',
          icon: 'edit',
          label: t('menu.editLabel'),
          shortcut: SHORTCUTS.edit,
          disabled: only.locked,
          run: () => editor.editText(only.id),
        });
      }
      if (lines.length === 0) {
        out.push({
          id: 'change-shape',
          label: t('menu.changeShape'),
          submenu: choices<BoxShapeKind>(
            'shape',
            [
              { value: 'rect', label: t('menu.kind.rect') },
              { value: 'ellipse', label: t('menu.kind.ellipse') },
              { value: 'diamond', label: t('menu.kind.diamond') },
            ],
            shared(boxes.map((el) => el.shape as BoxShapeKind)),
            (shape) => editor.updateShapes({ shape }, ids),
          ),
        });
      } else if (boxes.length === 0) {
        out.push({
          id: 'convert-line',
          label: t('menu.convertTo'),
          submenu: choices<LineKind>(
            'line-kind',
            [
              { value: 'line', label: t('menu.kind.line') },
              { value: 'arrow', label: t('menu.kind.arrow') },
            ],
            shared(lines.map(lineKindOf)) ?? undefined,
            (shape) => editor.updateLines({ shape }, ids),
          ),
        });
      }
      out.push(
        {
          id: 'stroke-style',
          label: t('menu.strokeStyle'),
          submenu: choices<Dash>(
            'dash',
            [
              { value: 'solid', label: t('menu.strokeStyle.solid') },
              { value: 'dashed', label: t('menu.strokeStyle.dashed') },
              { value: 'dotted', label: t('menu.strokeStyle.dotted') },
            ],
            shared(all.map((el) => el.strokeDash ?? 'solid')),
            (strokeDash) => style({ strokeDash }),
          ),
        },
        {
          id: 'sloppiness',
          label: t('menu.sloppiness'),
          submenu: choices<'neat' | 'hand'>(
            'sloppiness',
            [
              { value: 'neat', label: t('menu.sloppiness.neat') },
              { value: 'hand', label: t('menu.sloppiness.hand') },
            ],
            shared(all.map((el) => el.strokeStyle)),
            (strokeStyle) => style({ strokeStyle }),
          ),
        },
      );
      if (boxes.length === 0) {
        out.push({
          id: 'line-shape',
          label: t('menu.lineShape'),
          submenu: choices<LineRoute>(
            'route',
            [
              { value: 'straight', label: t('menu.lineShape.straight') },
              { value: 'curve', label: t('menu.lineShape.curve') },
              { value: 'elbow', label: t('menu.lineShape.elbow') },
              { value: 'smooth', label: t('menu.lineShape.smooth') },
            ],
            shared(lines.map((el) => el.route ?? 'straight')),
            (route) => editor.updateLines({ route }, ids),
          ),
        });
      }
      // Edges: rectangles only.
      if (lines.length === 0 && boxes.every((el) => el.shape === 'rect')) {
        out.push({
          id: 'edges',
          label: t('menu.edges'),
          submenu: choices<'sharp' | 'round'>(
            'edges',
            [
              { value: 'sharp', label: t('menu.edges.sharp') },
              { value: 'round', label: t('menu.edges.round') },
            ],
            shared(boxes.map((el) => el.edges)),
            (edges) => editor.updateShapes({ edges }, ids),
          ),
        });
      }
      if (lines.length === 0) {
        out.push({
          id: 'fill-style',
          label: t('menu.fillStyle'),
          submenu: choices<FillStyle>(
            'fill',
            [
              { value: 'solid', label: t('menu.fillStyle.solid') },
              { value: 'hachure', label: t('menu.fillStyle.hachure') },
              { value: 'cross', label: t('menu.fillStyle.cross') },
              { value: 'dots', label: t('menu.fillStyle.dots') },
            ],
            shared(boxes.map((el) => el.fillStyle ?? 'solid')),
            (fillStyle) => editor.updateShapes({ fillStyle }, ids),
          ),
        });
      }
      return out;
    },
  },
];
