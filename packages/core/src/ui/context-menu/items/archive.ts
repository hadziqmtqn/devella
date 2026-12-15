// The document as a file, on the empty canvas after Export whole canvas: Save as .devella file
// (the document with its pictures, to move to another device) and Open .devella file… (in place
// of this document). Shown only where the built-in UI can download and pick files.

import { BANDS, type MenuSection } from '../registry';

export const archiveSections: readonly MenuSection[] = [
  {
    id: 'canvas-archive',
    target: 'canvas',
    band: BANDS.canvas.export,
    order: 10,
    items: ({ t, archive }) =>
      archive
        ? [
            {
              id: 'save-archive',
              label: t('menu.saveArchive'),
              icon: 'save',
              run: () => archive.save(),
            },
            {
              id: 'open-archive',
              label: t('menu.openArchive'),
              icon: 'open',
              run: () => archive.open(),
            },
          ]
        : null,
  },
];
