// The bubble for pictures (the prototype's): Caption, pressed when the picture has one, starts
// typing it; Replace picks another file for it. Both for one picture.

import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import type { BarEntry } from '../model';
import { action, type BubbleContext, toggle } from './chips';

export function imageGroups(
  context: BubbleContext,
  pictures: readonly Frozen<ImageElement>[],
): BarEntry[][] {
  const { editor, t } = context;
  const only = pictures.length === 1 ? pictures[0] : undefined;
  if (!only || only.locked) return [];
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
  return [group];
}
