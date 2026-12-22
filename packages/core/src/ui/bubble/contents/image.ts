// The bubble for pictures (the prototype's): Caption, pressed when the picture has one, starts
// typing it; Replace picks another file for it. Both for one picture. Icons from a pack (their
// asset has a `source`) used as diagram nodes also get a Size chip: 32 / 48 / 64 px (#262).

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import { ICON_QUICK_SIZES, imageSize } from '../../../image';
import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import type { BarChip, BarEntry } from '../model';
import { action, type BubbleContext, choiceChip, shared, toggle } from './chips';

export function imageGroups(
  context: BubbleContext,
  pictures: readonly Frozen<ImageElement>[],
): BarEntry[][] {
  const { editor, t } = context;
  const groups: BarEntry[][] = [];
  const only = pictures.length === 1 ? pictures[0] : undefined;
  if (only && !only.locked) {
    const caption = toggle(
      'caption',
      t(only.caption ? 'menu.editCaption' : 'menu.addCaption'),
      { text: t('image.caption') },
      Boolean(only.caption),
      () => editor.editText(only.id),
    );
    const group: BarEntry[] = [caption];
    if (editor.canInsertImages()) {
      group.push(
        action('replace', t('image.replaceTip'), { text: t('image.replace') }, () =>
          editor.pickImages({ replace: only.id }),
        ),
      );
    }
    groups.push(group);
  }
  const size = iconSizeChip(editor, t, context.ids, pictures);
  if (size) groups.push([size]);
  return groups;
}

/**
 * The Size chip of icons from a pack: their longest side, 32, 48 or 64 px, proportions kept, one
 * undo step. Null unless every picture is an unlocked icon. The panel shows it as a row.
 */
export function iconSizeChip(
  editor: Editor,
  t: Translate,
  ids: readonly string[],
  pictures: readonly Frozen<ImageElement>[],
): BarChip | null {
  const assets = editor.getDocument().assets;
  if (pictures.length === 0) return null;
  if (!pictures.every((el) => !el.locked && assets[el.assetId]?.source)) return null;
  const current = shared(pictures.map(imageSize));
  return choiceChip(
    'icon-size',
    t('image.size'),
    ICON_QUICK_SIZES.map((size) => ({
      value: size as number,
      label: t('image.size.px', { size }),
      face: { text: String(size) },
    })),
    current,
    (size) => editor.setImageSize(size, ids),
    { text: current === undefined ? '–' : String(current) },
  );
}
