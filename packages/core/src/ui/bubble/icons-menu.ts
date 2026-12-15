// The context menu's own icons, 24 × 24 and stroked like the toolbar's: clipboard actions, moving
// and renaming, saving and opening a file, zooming. The menu draws the rest from the toolbar's,
// the bubble's and the panel's sets.

import type { IconShape } from '../toolbar/icons';

export type MenuIconName = 'cut' | 'copy' | 'paste' | 'move' | 'edit' | 'save' | 'open' | 'zoom';

export const MENU_ICONS: Readonly<Record<MenuIconName, readonly IconShape[]>> = {
  cut: [
    ['circle', 7, 17.5, 2.6],
    ['circle', 17, 17.5, 2.6],
    ['path', 'M8.6 15.4 17 4.5M15.4 15.4 7 4.5'],
  ],
  copy: [
    ['rect', 9, 9, 11, 11, 2.2],
    ['path', 'M15 9V6.2A2.2 2.2 0 0 0 12.8 4H6.2A2.2 2.2 0 0 0 4 6.2v6.6A2.2 2.2 0 0 0 6.2 15H9'],
  ],
  paste: [
    [
      'path',
      'M9 5H7.2A2.2 2.2 0 0 0 5 7.2v11.6A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2V7.2A2.2 2.2 0 0 0 16.8 5H15',
    ],
    ['rect', 9, 3, 6, 4, 1.2],
  ],
  move: [
    ['path', 'M14 4.5h3.3a2.2 2.2 0 0 1 2.2 2.2v10.6a2.2 2.2 0 0 1-2.2 2.2H14'],
    ['path', 'M4 12h11M11.5 8.5 15 12l-3.5 3.5'],
  ],
  edit: [['path', 'M14.5 5.5l4 4L9 19H5v-4zM12.5 7.5l4 4']],
  save: [['path', 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14']],
  open: [
    [
      'path',
      'M4 7.2A2.2 2.2 0 0 1 6.2 5h3.4l2 2.2h6.2a2.2 2.2 0 0 1 2.2 2.2v7.4a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 16.8z',
    ],
  ],
  zoom: [
    ['circle', 10.5, 10.5, 6.2],
    ['path', 'M15 15l5 5M10.5 8v5M8 10.5h5'],
  ],
};

export function isMenuIcon(name: string): name is MenuIconName {
  return Object.hasOwn(MENU_ICONS, name);
}
