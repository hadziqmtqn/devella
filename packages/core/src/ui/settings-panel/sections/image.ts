// The panel's rows for pictures (the prototype's): Caption (None, or Caption, which starts typing
// one), Size for icons from a pack (32 / 48 / 64 px), Tint for one-colour SVG files (Original
// colours or an ink), and Picture: Original shape and Replace…. Pure.

import { INK_SWATCHES } from '../../../color';
import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import { shared } from '../../bubble/contents/chips';
import { iconSizeChip } from '../../bubble/contents/image';
import type { BarButton } from '../../bubble/model';
import { chipRow, type PanelRow, textChoices } from '../model';
import { type PaletteContext, paletteRow } from '../palette/row';
import type { SectionContext } from '.';

type Context = Pick<SectionContext, 'editor' | 't'> & { readonly ids: readonly string[] };

export function imageRows(
  context: Context & { readonly elements: readonly Frozen<ImageElement>[] },
  palette: PaletteContext,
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
  const size = iconSizeChip(editor, t, ids, elements);
  if (size) rows.push(chipRow(size));
  const assets = editor.getDocument().assets;
  if (
    elements.every((el) => assets[el.assetId]?.kind === 'svg' && assets[el.assetId]?.monochrome)
  ) {
    // Null here is the picture's own colours, not "no colour"; `auto` the surface's ink.
    const inks = INK_SWATCHES;
    const original = t('image.tint.original');
    rows.push(
      paletteRow(palette, {
        id: 'tint',
        label: t('image.tint'),
        colors: [null, ...inks],
        current: shared(elements.map((el) => el.tint ?? null)),
        apply: (color) => editor.setImageTint(color, ids),
        name: (color) => (color === null ? original : undefined),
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
