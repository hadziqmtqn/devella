// Pictures: Add caption or Edit caption, Original shape (to every selected picture) and Replace
// image… (one picture), as in the prototype.

import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import type { MenuEntry } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { single } from './text';

export const imageSections: readonly MenuSection[] = [
  {
    id: 'image',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const { editor, t, elements } = context;
      const pictures = elements.filter((el): el is Frozen<ImageElement> => el.type === 'image');
      if (pictures.length === 0 || pictures.length !== elements.length) return null;
      const ids = pictures.map((el) => el.id);
      const allLocked = pictures.every((el) => el.locked);
      const out: MenuEntry[] = [];
      const el = single(context) as Frozen<ImageElement> | null;
      if (el) {
        out.push({
          id: 'caption',
          icon: 'label',
          label: t(el.caption ? 'menu.editCaption' : 'menu.addCaption'),
          shortcut: SHORTCUTS.edit,
          disabled: el.locked,
          run: () => editor.editText(el.id),
        });
      }
      out.push({
        id: 'original-shape',
        label: t('image.originalShape'),
        disabled: allLocked,
        run: () => editor.restoreImageShape(ids),
      });
      if (el) {
        out.push({
          id: 'replace-image',
          icon: 'image',
          label: t('menu.replaceImage'),
          disabled: el.locked || !editor.canInsertImages(),
          run: () => editor.pickImages({ replace: el.id }),
        });
      }
      return out;
    },
  },
];
