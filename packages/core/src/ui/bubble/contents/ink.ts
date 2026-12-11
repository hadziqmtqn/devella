// The bubble for what the drawing tools leave (spec table): pen and highlighter strokes, colour and
// thickness (a px slider); washi tape, colour, pattern and recall cover (no width: the
// prototype's). The strip's lists, as chips.

import { INK_SWATCHES, TAPE_SWATCHES } from '../../../color';
import { TAPE_PATTERNS } from '../../../drawing/settings';
import type { HighlightElement, StrokeElement, TapeElement } from '../../../model';
import { HIGHLIGHTS } from '../../../richtext/highlights';
import type { Frozen } from '../../../store';
import type { BarEntry } from '../model';
import {
  type BubbleContext,
  choiceChip,
  favoriteColorChip,
  shared,
  thicknessChip,
  toggle,
} from './chips';

type Inked = Frozen<StrokeElement> | Frozen<HighlightElement> | Frozen<TapeElement>;

/** Colour and thickness for pen strokes (`stroke`) or highlighter strokes (`highlight`). */
export function strokeGroups(context: BubbleContext, els: readonly Inked[]): BarEntry[][] {
  const { editor, t, ids } = context;
  const marker = els[0]?.type === 'highlight';
  return [
    [
      favoriteColorChip(
        context,
        'ink',
        t(marker ? 'bubble.markerColor' : 'bubble.ink'),
        marker ? Object.values(HIGHLIGHTS) : INK_SWATCHES,
        shared(els.map((el) => el.color)),
        (color) => color && editor.setDrawingStyle({ color }, ids),
      ),
      thicknessChip(
        context,
        marker ? 'highlighter' : 'pen',
        t('bubble.thickness'),
        t(marker ? 'panel.markerThickness' : 'panel.penThickness'),
        shared(els.map((el) => el.size)),
        (size, gesture) => editor.setDrawingStyle({ size }, ids, { gesture }),
      ),
    ],
  ];
}

export function tapeGroups(
  context: BubbleContext,
  tapes: readonly Frozen<TapeElement>[],
): BarEntry[][] {
  const { editor, t, ids } = context;
  const cover = tapes.every((el) => el.cover === true);
  return [
    [
      favoriteColorChip(
        context,
        'tape-color',
        t('bubble.tapeColor'),
        TAPE_SWATCHES,
        shared(tapes.map((el) => el.color)),
        (color) => color && editor.setDrawingStyle({ color }, ids),
      ),
      choiceChip(
        'pattern',
        t('bubble.pattern'),
        TAPE_PATTERNS.map((pattern) => ({
          value: pattern,
          label: t(`bubble.pattern.${pattern}`),
          face: { icon: `pattern-${pattern}` as const },
        })),
        shared(tapes.map((el) => el.pattern)),
        (pattern) => editor.setDrawingStyle({ pattern }, ids),
      ),
      toggle('cover', t('bubble.cover'), { icon: 'cover' }, cover, () =>
        editor.setDrawingStyle({ cover: !cover }, ids),
      ),
    ],
  ];
}
