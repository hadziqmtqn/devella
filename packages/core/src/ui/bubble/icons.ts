// The bubble's and strip's own icons, 24 × 24 and stroked like the toolbar's. Block icons (shapes,
// lines, to-do, table) come from the toolbar's set.

import { drawIcon, type IconName, type IconShape, icon } from '../toolbar/icons';
import { isMenuIcon, MENU_ICONS, type MenuIconName } from './icons-menu';
import { isPanelIcon, type PanelIconName, panelIcon } from './icons-panel';

export type BubbleIconName =
  | 'trash'
  | 'more'
  | 'bold'
  | 'underline'
  | 'link'
  | 'list'
  | 'pin'
  | 'keep'
  | 'tape'
  | 'label'
  | 'add-row'
  | 'add-column'
  | 'insert-row-above'
  | 'insert-column-left'
  | 'delete-row'
  | 'delete-column'
  | 'move-row-up'
  | 'move-row-down'
  | 'move-column-left'
  | 'move-column-right'
  | 'add-task'
  | 'route-straight'
  | 'route-curve'
  | 'route-elbow'
  | 'route-smooth'
  | 'group'
  | 'ungroup'
  | 'cover'
  | 'fill-solid'
  | 'fill-hachure'
  | 'fill-cross'
  | 'fill-dots'
  | 'pattern-plain'
  | 'pattern-stripes'
  | 'pattern-dots'
  | 'pattern-grid'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'align-top'
  | 'align-middle'
  | 'align-bottom';

const SQUARE: IconShape = ['rect', 4.2, 4.2, 15.6, 15.6, 3.6];
const HACHURE = 'M5.5 12.5 12.5 5.5M5.5 18.5 18.5 5.5M11.5 18.5 18.5 11.5';
const STRIP: IconShape = ['rect', 3, 7.8, 18, 8.4, 1.2];

const ICONS: Readonly<Record<BubbleIconName, readonly IconShape[]>> = {
  trash: [
    ['path', 'M4.5 7h15M9.5 7V5.2c0-.7.5-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2V7'],
    [
      'path',
      'M6.5 7l.9 11.6c.1 1 .9 1.9 2 1.9h5.2c1 0 1.9-.8 2-1.9L17.5 7M10.2 10.5v6M13.8 10.5v6',
    ],
  ],
  more: [
    ['circle', 6, 12, 1.3],
    ['circle', 12, 12, 1.3],
    ['circle', 18, 12, 1.3],
  ],
  bold: [['path', 'M7.5 5h5.3a3.3 3.3 0 0 1 0 6.6H7.5zM7.5 11.6h6.2a3.7 3.7 0 0 1 0 7.4H7.5z']],
  underline: [['path', 'M7.5 4.5v6.5a4.5 4.5 0 0 0 9 0V4.5M6 19.5h12']],
  link: [
    ['path', 'M10.4 13.6a3.6 3.6 0 0 0 5.1 0l3-3a3.6 3.6 0 0 0-5.1-5.1l-1.1 1.1'],
    ['path', 'M13.6 10.4a3.6 3.6 0 0 0-5.1 0l-3 3a3.6 3.6 0 0 0 5.1 5.1l1.1-1.1'],
  ],
  list: [
    ['circle', 5.5, 7, 1],
    ['circle', 5.5, 12, 1],
    ['circle', 5.5, 17, 1],
    ['path', 'M9.5 7h9M9.5 12h9M9.5 17h9'],
  ],
  pin: [
    ['circle', 12, 8, 3.6],
    ['path', 'M12 11.6v8.4'],
  ],
  /** A thumbtack: keep the settings panel open (the prototype's pin). */
  keep: [['path', 'M9.5 4h5l-.8 5.2 3.3 3.3v1.5H7v-1.5l3.3-3.3zM12 14v6']],
  tape: [
    ['path', 'M5 8.5l13.5-2.8 1 4.8L6 13.3z'],
    ['path', 'M8.5 7.8l1 4.7M12.5 7l1 4.7M16.2 6.2l1 4.7'],
  ],
  label: [
    ['rect', 3.8, 3.8, 16.4, 16.4, 4],
    ['path', 'M8.6 16.2 12 7.8l3.4 8.4M9.9 13.1h4.2'],
  ],
  'add-row': [
    ['rect', 3.5, 4.5, 17, 9, 2.5],
    ['path', 'M3.5 9h17M12 16.5v5M9.5 19h5'],
  ],
  'add-column': [
    ['rect', 3.5, 3.5, 9, 17, 2.5],
    ['path', 'M8 3.5v17M16.5 12h5M19 9.5v5'],
  ],
  // Add row and Add column put the plus below and right; these put it above and left.
  'insert-row-above': [
    ['rect', 3.5, 10.5, 17, 9, 2.5],
    ['path', 'M3.5 15h17M12 2.5v5M9.5 5h5'],
  ],
  'insert-column-left': [
    ['rect', 11.5, 3.5, 9, 17, 2.5],
    ['path', 'M16 3.5v17M2.5 12h5M5 9.5v5'],
  ],
  'delete-row': [
    ['rect', 3.5, 4.5, 17, 9, 2.5],
    ['path', 'M3.5 9h17M9.5 19h5'],
  ],
  'delete-column': [
    ['rect', 3.5, 3.5, 9, 17, 2.5],
    ['path', 'M8 3.5v17M16.5 12h5'],
  ],
  'move-row-up': [
    ['rect', 3.5, 12, 17, 8, 2.5],
    ['path', 'M12 9.5v-6M9 6.5l3-3 3 3'],
  ],
  'move-row-down': [
    ['rect', 3.5, 4, 17, 8, 2.5],
    ['path', 'M12 14.5v6M9 17.5l3 3 3-3'],
  ],
  'move-column-left': [
    ['rect', 12, 3.5, 8, 17, 2.5],
    ['path', 'M9.5 12h-6M6.5 9l-3 3 3 3'],
  ],
  'move-column-right': [
    ['rect', 4, 3.5, 8, 17, 2.5],
    ['path', 'M14.5 12h6M17.5 9l3 3-3 3'],
  ],
  'add-task': [
    ['circle', 12, 12, 8],
    ['path', 'M12 8.5v7M8.5 12h7'],
  ],
  'route-straight': [['path', 'M5 18 19 6']],
  'route-curve': [['path', 'M5 18C7 9 13 6 19 6']],
  'route-elbow': [['path', 'M5 18h7V6h7']],
  'route-smooth': [['path', 'M5 18c7 0 7-12 14-12']],
  group: [
    ['dashed', 'M4 4h16v16H4z'],
    ['rect', 7, 7, 5, 5, 1],
    ['rect', 12, 12, 5, 5, 1],
  ],
  ungroup: [
    ['rect', 4, 4, 7, 7, 1.5],
    ['rect', 13, 13, 7, 7, 1.5],
  ],
  cover: [
    ['path', 'M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6z'],
    ['circle', 12, 12, 2.6],
    ['path', 'M4.5 19.5l15-15'],
  ],
  // Fill styles, tape patterns and the align edges: the prototype's 20 px icons, scaled to 24.
  'fill-solid': [['solid', 4.2, 4.2, 15.6, 15.6, 3.6]],
  'fill-hachure': [SQUARE, ['path', HACHURE]],
  'fill-cross': [
    SQUARE,
    ['path', `${HACHURE}M5.5 11.5 12.5 18.5M5.5 5.5 18.5 18.5M11.5 5.5 18.5 12.5`],
  ],
  'fill-dots': [
    SQUARE,
    ['dot', 8.9, 8.9, 1.3],
    ['dot', 15.1, 8.9, 1.3],
    ['dot', 12, 12, 1.3],
    ['dot', 8.9, 15.1, 1.3],
    ['dot', 15.1, 15.1, 1.3],
  ],
  'pattern-plain': [STRIP],
  'pattern-stripes': [STRIP, ['path', 'M8.4 7.8l-3 8.4M13.2 7.8l-3 8.4M18 7.8l-3 8.4']],
  'pattern-dots': [STRIP, ['dot', 7.8, 12, 0.8], ['dot', 12, 12, 0.8], ['dot', 16.2, 12, 0.8]],
  'pattern-grid': [STRIP, ['path', 'M3 12h18M9 7.8v8.4M15 7.8v8.4']],
  'align-left': [
    ['path', 'M4.2 3.6v16.8'],
    ['rect', 7.2, 6, 12, 4.2, 1.2],
    ['rect', 7.2, 13.8, 7.2, 4.2, 1.2],
  ],
  'align-center': [
    ['path', 'M12 3.6v16.8'],
    ['rect', 5.4, 6, 13.2, 4.2, 1.2],
    ['rect', 7.8, 13.8, 8.4, 4.2, 1.2],
  ],
  'align-right': [
    ['path', 'M19.8 3.6v16.8'],
    ['rect', 4.8, 6, 12, 4.2, 1.2],
    ['rect', 9.6, 13.8, 7.2, 4.2, 1.2],
  ],
  'align-top': [
    ['path', 'M3.6 4.2h16.8'],
    ['rect', 6, 7.2, 4.2, 12, 1.2],
    ['rect', 13.8, 7.2, 4.2, 7.2, 1.2],
  ],
  'align-middle': [
    ['path', 'M3.6 12h16.8'],
    ['rect', 6, 5.4, 4.2, 13.2, 1.2],
    ['rect', 13.8, 7.8, 4.2, 8.4, 1.2],
  ],
  'align-bottom': [
    ['path', 'M3.6 19.8h16.8'],
    ['rect', 6, 4.8, 4.2, 12, 1.2],
    ['rect', 13.8, 9.6, 4.2, 7.2, 1.2],
  ],
};

/** Any icon the built-in UI draws: the bubble's, the toolbar's, the panel's or the menu's. */
export type UiIconName = BubbleIconName | IconName | PanelIconName | MenuIconName;

/** An icon from the bubble's set, the toolbar's, the panel's or the menu's. */
export function bubbleIcon(doc: Document, name: UiIconName): SVGSVGElement {
  if (isPanelIcon(name)) return panelIcon(doc, name);
  if (isMenuIcon(name)) return drawIcon(doc, name, MENU_ICONS[name]);
  return name in ICONS
    ? drawIcon(doc, name, ICONS[name as BubbleIconName])
    : icon(doc, name as IconName);
}
