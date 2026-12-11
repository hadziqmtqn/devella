// Washi tape (spec, Menu konteks, "Washi tape"): Cover tape or See-through, then Color, Pattern and
// Width, each with the value every selected strip shares ticked. The section shows when every
// selected block is tape; a choice restyles the unlocked strips in one undo step, and locked
// tape shows the items disabled. The choices are the tool strip's: its colours, patterns and
// width steps.

import { TAPE_SWATCHES } from '../../../color';
import { TAPE_PATTERNS, TAPE_SIZES } from '../../../drawing/settings';
import type { TapeElement } from '../../../model';
import type { Frozen } from '../../../store';
import { colorName } from '../../bubble/contents/chips';
import type { MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { choices, shared } from './common';

const lower = (color: string) => color.toLowerCase();

export const tapeSections: readonly MenuSection[] = [
  {
    id: 'tape',
    target: 'selection',
    band: BANDS.selection.kind,
    items: ({ editor, t, elements }) => {
      if (elements.length === 0 || !elements.every((el) => el.type === 'tape')) return null;
      const tapes = elements as readonly Frozen<TapeElement>[];
      const unlocked = tapes.filter((el) => !el.locked).map((el) => el.id);
      const disabled = unlocked.length === 0;
      const cover = shared(tapes.map((el) => el.cover === true));
      const sizes = TAPE_SIZES as Readonly<Record<string, number>>;
      const size = shared(tapes.map((el) => el.size));
      const look = (value: boolean, label: string): MenuItem => ({
        id: value ? 'tape-cover' : 'tape-see-through',
        label,
        check: 'radio',
        checked: cover === value,
        disabled,
        run: () => editor.setDrawingStyle({ cover: value }, unlocked),
      });
      return [
        look(true, t('menu.tapeCover')),
        look(false, t('menu.tapeSeeThrough')),
        {
          id: 'tape-color',
          label: t('menu.color'),
          disabled,
          submenu: choices(
            'tape-color',
            TAPE_SWATCHES.map((color) => ({
              value: lower(color),
              label: colorName(t, color),
              swatch: color,
            })),
            shared(tapes.map((el) => lower(el.color))),
            (color) => editor.setDrawingStyle({ color }, unlocked),
          ),
        },
        {
          id: 'tape-pattern',
          label: t('menu.pattern'),
          disabled,
          submenu: choices(
            'tape-pattern',
            TAPE_PATTERNS.map((pattern) => ({
              value: pattern,
              label: t(`bubble.pattern.${pattern}`),
            })),
            shared(tapes.map((el) => el.pattern)),
            (pattern) => editor.setDrawingStyle({ pattern }, unlocked),
          ),
        },
        {
          id: 'tape-width',
          label: t('menu.width'),
          disabled,
          submenu: choices(
            'tape-width',
            Object.keys(sizes).map((step) => ({
              value: step,
              label: t('bubble.sizeStep', { size: step }),
            })),
            Object.keys(sizes).find((step) => sizes[step] === size),
            (step) => editor.setDrawingStyle({ size: sizes[step] }, unlocked),
          ),
        },
      ];
    },
  },
];
