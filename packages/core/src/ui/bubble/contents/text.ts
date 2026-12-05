// The bubble for text boxes and sticky notes (spec table): font, size and ink (a note: its colour
// and pin or tape instead of ink), bold, underline, link and list. Formatting covers all the text
// of every selected block, one undo step each.

import { INK_SWATCHES } from '../../../color';
import type { NoteElement, TextElement } from '../../../model';
import type { ListStyle } from '../../../richtext/format';
import { pageLinkSuggestions } from '../../../richtext/links';
import type { Frozen } from '../../../store';
import { NOTE_COLORS } from '../../../text/blocks';
import { TEXT_SIZES } from '../../../text/style';
import type { BarEntry } from '../model';
import {
  type BubbleContext,
  choiceChip,
  colorChip,
  fontChip,
  shared,
  sizeChip,
  toggle,
} from './chips';

type TextBlock = Frozen<TextElement> | Frozen<NoteElement>;

const LISTS: readonly ListStyle[] = ['none', 'bullet', 'number', 'check'];

/** The groups for text boxes (`note` false) or sticky notes. */
export function textGroups(context: BubbleContext, blocks: readonly TextBlock[]): BarEntry[][] {
  const { editor, t, ids } = context;
  const notes = blocks.filter((el): el is Frozen<NoteElement> => el.type === 'note');
  const font = shared(blocks.map((el) => el.style.font));
  const size = shared(blocks.map((el) => el.style.fontSize));
  const style = [
    fontChip(context, font, (f) => editor.setTextStyle({ font: f }, ids)),
    sizeChip(context, 'size', t('bubble.size'), TEXT_SIZES, size, (s) =>
      editor.setTextStyle({ fontSize: s }, ids),
    ),
  ];
  const groups: BarEntry[][] = [];
  if (notes.length > 0) {
    const pinned = notes.every((el) => el.pinned === true);
    groups.push([
      colorChip(
        context,
        'note-color',
        t('bubble.noteColor'),
        Object.values(NOTE_COLORS),
        shared(notes.map((el) => el.color)),
        (color) => color && editor.setNoteStyle({ color }, ids),
      ),
      toggle('pin', t('bubble.pin'), { icon: pinned ? 'pin' : 'tape' }, pinned, () =>
        editor.setNoteStyle({ pinned: !pinned }, ids),
      ),
    ]);
    groups.push(style);
  } else {
    groups.push([
      ...style,
      colorChip(
        context,
        'ink',
        t('bubble.ink'),
        INK_SWATCHES,
        shared(blocks.map((el) => el.style.color)),
        (color) => color && editor.setTextStyle({ color }, ids),
      ),
    ]);
  }
  const format = editor.getTextFormat(ids);
  groups.push([
    toggle('bold', t('bubble.bold'), { icon: 'bold' }, format?.bold === true, () =>
      editor.formatText({ bold: !format?.bold }, ids),
    ),
    toggle(
      'underline',
      t('bubble.underline'),
      { icon: 'underline' },
      format?.underline === true,
      () => editor.formatText({ underline: !format?.underline }, ids),
    ),
    {
      kind: 'field',
      id: 'link',
      label: t('bubble.link'),
      face: { icon: 'link' },
      pressed: !!format?.link,
      value: format?.link ?? '',
      placeholder: t('bubble.linkPlaceholder'),
      apply: (value) => editor.formatText({ link: value.trim() === '' ? null : value.trim() }, ids),
      suggest: (value) => pageLinkSuggestions(editor.getDocument(), value),
    },
  ]);
  groups.push([
    {
      ...choiceChip(
        'list',
        t('bubble.list'),
        LISTS.map((list) => ({
          value: list,
          label: t(`bubble.list.${list}`),
          face: { text: t(`bubble.list.${list}`) },
        })),
        format?.list ?? undefined,
        (list) => editor.formatText({ list }, ids),
      ),
      face: { icon: 'list' },
    },
  ]);
  return groups;
}
