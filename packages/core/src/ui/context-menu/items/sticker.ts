// Save as sticker, after Duplicate (spec, "Stiker, tape penutup, dan pin"): the selected blocks
// and ink are kept as one of the user's own stickers, in this browser, and show under My
// stickers in the sticker picker. Shown only when the built-in UI has somewhere to keep them.

import type { MenuSection } from '../registry';
import { BANDS } from '../registry';
import { targetIds } from './common';

export const stickerSections: readonly MenuSection[] = [
  {
    id: 'save-sticker',
    target: 'selection',
    band: BANDS.selection.edit,
    order: 50,
    items: ({ t, event, saveSticker }) => {
      const ids = targetIds(event);
      if (!saveSticker || ids.length === 0) return null;
      return [
        {
          id: 'save-sticker',
          label: t('menu.saveSticker'),
          icon: 'sticker',
          run: () => saveSticker(ids),
        },
      ];
    },
  },
];
