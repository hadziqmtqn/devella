// The strip for the tools that place text blocks (the prototype's `ebItems` with a tool active):
// text, font, size and ink; sticky note, its colour, pin, font and size; to-do list, its card
// colour; table, its header row colour. What is set is kept for the next block the tool places.
// Pure: builds bar entries.

import { INK_SWATCHES } from '../../color';
import { NOTE_COLORS } from '../../text/blocks';
import { TODO_COLORS } from '../../todo/commands';
import {
  type BubbleContext,
  colorChip,
  fontChip,
  fontSizeChip,
  toggle,
} from '../bubble/contents/chips';
import type { BarEntry } from '../bubble/model';
import type { PropScope } from '../props/scope';

/** The groups of the strip for a text block tool's `scope`. */
export function blockStripGroups(scope: PropScope): BarEntry[][] {
  const { t } = scope;
  const context: BubbleContext = { editor: scope.editor, t, ids: [], elements: [] };
  const color = (
    id: string,
    label: string,
    colors: readonly string[],
    prop: 'ink' | 'note' | 'card' | 'headerFill',
  ) => colorChip(context, id, label, colors, scope.value(prop), (c) => c && scope.set(prop, c));
  const writing: BarEntry[] = [
    fontChip(context, scope.value('font'), (font) => scope.set('font', font)),
    fontSizeChip(context, scope.value('fontSize'), (size, gesture) =>
      scope.set('fontSize', size, gesture),
    ),
  ];
  switch (scope.tool) {
    case 'text':
      return [[...writing, color('ink', t('bubble.ink'), INK_SWATCHES, 'ink')]];
    case 'note': {
      const pinned = scope.value('pinned') === true;
      return [
        [
          color('note-color', t('bubble.noteColor'), Object.values(NOTE_COLORS), 'note'),
          toggle('pin', t('bubble.pin'), { icon: pinned ? 'pin' : 'tape' }, pinned, () =>
            scope.set('pinned', !pinned),
          ),
        ],
        writing,
      ];
    }
    case 'todo':
      return [[color('card-color', t('bubble.cardColor'), Object.values(TODO_COLORS), 'card')]];
    case 'table':
      return [
        [color('header-color', t('bubble.headerColor'), Object.values(NOTE_COLORS), 'headerFill')],
      ];
    default:
      return [];
  }
}
