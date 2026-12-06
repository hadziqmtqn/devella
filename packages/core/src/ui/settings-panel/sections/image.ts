// The panel's rows for pictures (the prototype's): Caption (None, or Caption, which starts typing
// one), Tint for one-colour SVG files (Original colours or an ink), and Picture: Original shape
// and Replace…. Pure.

import { INK_SWATCHES } from '../../../color';
import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import { colorChip, shared } from '../../bubble/contents/chips';
import type { BarButton } from '../../bubble/model';
import { chipRow, type PanelRow, textChoices } from '../model';
import type { SectionContext } from '.';

type Context = Pick<SectionContext, 'editor' | 't'> & { readonly ids: readonly string[] };

export function imageRows(
  context: Context & { readonly elements: readonly Frozen<ImageElement>[] },
): PanelRow[] {
  const { editor, t, ids, elements } = context;
  const only = elements.length === 1 ? elements[0] : undefined;
  const rows: PanelRow[] = [
    textChoices(
      'caption',
      t('image.caption'),
      [
        [false, t('image.caption.none')],
        [true, t('image.caption')],
      ],
      shared(elements.map((el) => Boolean(el.caption))),
      (on) => {
        if (!on) editor.setImageCaption(null, ids);
        else if (only) editor.editText(only.id);
      },
    ),
  ];
  const assets = editor.getDocument().assets;
  if (
    elements.every((el) => assets[el.assetId]?.kind === 'svg' && assets[el.assetId]?.monochrome)
  ) {
    const inks = INK_SWATCHES.filter((color) => color !== 'auto');
    const chip = colorChip(
      { ...context, elements },
      'tint',
      t('image.tint'),
      [null, ...inks],
      shared(elements.map((el) => el.tint ?? null)),
      (color) => editor.setImageTint(color, ids),
    );
    // Null here is the picture's own colours, not "no colour".
    const original = t('image.tint.original');
    rows.push(
      chipRow({
        ...chip,
        choices: chip.choices.map((c) =>
          'color' in c.face && c.face.color === null ? { ...c, label: original } : c,
        ),
      }),
    );
  }
  const picture: BarButton[] = [
    {
      kind: 'button',
      id: 'original-shape',
      label: t('image.originalShapeTip'),
      face: { text: t('image.originalShape') },
      run: () => editor.restoreImageShape(ids),
    },
  ];
  if (only && editor.canInsertImages()) {
    picture.push({
      kind: 'button',
      id: 'replace',
      label: t('image.replaceTip'),
      face: { text: t('menu.replaceImage') },
      run: () => editor.pickImages({ replace: only.id }),
    });
  }
  rows.push({ id: 'picture', label: t('image.picture'), entries: picture });
  return rows;
}
