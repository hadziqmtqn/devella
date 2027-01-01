// The settings panel's own icons, the prototype's 20 × 20 ones (drawn in a 20-unit box, stroked
// like the rest): rotation, stacking order and duplicate, edges, orientation, text alignment,
// check styles, sloppiness, stroke styles, distribute, list kinds and deleting a table row or
// column.

import { drawIcon, type IconShape } from '../toolbar/icons';

export type PanelIconName =
  | 'rotate-left'
  | 'rotate-right'
  | 'front'
  | 'back'
  | 'duplicate'
  | 'edge-sharp'
  | 'edge-round'
  | 'portrait'
  | 'landscape'
  | 'text-left'
  | 'text-center'
  | 'text-right'
  | 'check-round'
  | 'check-square'
  | 'neat'
  | 'hand'
  | 'dash-solid'
  | 'dash-dashed'
  | 'dash-dotted'
  | 'head-none'
  | 'head-start-arrow'
  | 'head-start-one'
  | 'head-start-many'
  | 'head-start-one-or-many'
  | 'head-end-arrow'
  | 'head-end-one'
  | 'head-end-many'
  | 'head-end-one-or-many'
  | 'distribute-h'
  | 'distribute-v'
  | 'list-bullet'
  | 'list-number'
  | 'list-check'
  | 'delete-row'
  | 'delete-column';

const ICONS: Readonly<Record<PanelIconName, readonly IconShape[]>> = {
  'rotate-left': [
    ['path', 'M5.5 8.5A5.5 5.5 0 1 1 6 13.6'],
    ['path', 'M5.2 4.6v4.2h4.2'],
  ],
  'rotate-right': [
    ['path', 'M14.5 8.5A5.5 5.5 0 1 0 14 13.6'],
    ['path', 'M14.8 4.6v4.2h-4.2'],
  ],
  front: [
    ['solid', 7, 3.5, 9, 9, 1.5],
    ['path', 'M4 7.5v7A1.5 1.5 0 0 0 5.5 16h7'],
  ],
  back: [
    ['path', 'M7 4.5h7.5A1.5 1.5 0 0 1 16 6v7.5'],
    ['solid', 4, 7.5, 9, 9, 1.5],
  ],
  duplicate: [
    ['rect', 7, 7, 9, 9, 1.5],
    ['path', 'M4 12.5v-7A1.5 1.5 0 0 1 5.5 4h7'],
  ],
  'edge-sharp': [['path', 'M4.5 16V4.5H16']],
  'edge-round': [['path', 'M4.5 16v-5.5a6 6 0 0 1 6-6H16']],
  portrait: [['rect', 6, 3.5, 8, 13, 1.6]],
  landscape: [['rect', 3.5, 6, 13, 8, 1.6]],
  'text-left': [['path', 'M4 6h12M4 10h8M4 14h11']],
  'text-center': [['path', 'M4 6h12M6 10h8M4.5 14h11']],
  'text-right': [['path', 'M4 6h12M8 10h8M5 14h11']],
  'check-round': [
    ['circle', 10, 10, 5.8],
    ['path', 'M7.3 10.2l1.8 1.8 3.5-3.8'],
  ],
  'check-square': [
    ['rect', 4.2, 4.2, 11.6, 11.6, 2.5],
    ['path', 'M7.3 10.2l1.8 1.8 3.5-3.8'],
  ],
  neat: [['path', 'M3 14 17 6']],
  hand: [['path', 'M3 14c2.5-1 4-2.4 5.6-3.4S12.8 7.4 17 6.2']],
  'dash-solid': [['path', 'M3 10h14']],
  'dash-dashed': [['path', 'M3 10h3.4M8.3 10h3.4M13.6 10h3.4']],
  'dash-dotted': [
    ['dot', 3.5, 10, 1.2],
    ['dot', 7, 10, 1.2],
    ['dot', 10.5, 10, 1.2],
    ['dot', 14, 10, 1.2],
    ['dot', 17, 10, 1.2],
  ],
  'head-none': [['path', 'M3.5 10h13']],
  'head-start-arrow': [['path', 'M16.5 10h-13M7.5 6l-4 4 4 4']],
  'head-start-one': [['path', 'M16.5 10h-13M6.5 6v8']],
  'head-start-many': [['path', 'M16.5 10h-13M3.5 5.5 9.5 10l-6 4.5']],
  'head-start-one-or-many': [['path', 'M16.5 10h-13M3.5 5.5 9.5 10l-6 4.5M12 6v8']],
  'head-end-arrow': [['path', 'M3.5 10h13M12.5 6l4 4-4 4']],
  'head-end-one': [['path', 'M3.5 10h13M13.5 6v8']],
  'head-end-many': [['path', 'M3.5 10h13M16.5 5.5 10.5 10l6 4.5']],
  'head-end-one-or-many': [['path', 'M3.5 10h13M16.5 5.5 10.5 10l6 4.5M8 6v8']],
  'distribute-h': [
    ['path', 'M3 4v12M17 4v12'],
    ['rect', 8.25, 6, 3.5, 8, 1],
  ],
  'distribute-v': [
    ['path', 'M4 3h12M4 17h12'],
    ['rect', 6, 8.25, 8, 3.5, 1],
  ],
  'list-bullet': [
    ['dot', 4.5, 6, 1.1],
    ['dot', 4.5, 10, 1.1],
    ['dot', 4.5, 14, 1.1],
    ['path', 'M8 6h8.5M8 10h8.5M8 14h8.5'],
  ],
  'list-number': [
    ['path', 'M3.6 4.8 4.8 4v4M8 6h8.5M8 10h8.5M8 14h8.5'],
    ['path', 'M3.5 12.4c.3-.6 1.9-.7 1.9.3 0 .8-1.9 1.4-1.9 2.3h2'],
  ],
  'list-check': [
    ['rect', 3, 4, 4, 4, 1],
    ['path', 'M3.8 13.2l.9.9 1.6-1.8M9.5 6h7.5M9.5 13.5h7.5'],
  ],
  'delete-row': [
    ['rect', 3, 3.5, 14, 7.5, 2],
    ['path', 'M3 7.2h14M7.5 15.5h5'],
  ],
  'delete-column': [
    ['rect', 3.5, 3, 7.5, 14, 2],
    ['path', 'M7.2 3v14M13.5 10h5'],
  ],
};

export function isPanelIcon(name: string): name is PanelIconName {
  return Object.hasOwn(ICONS, name);
}

/** A panel icon, drawn in its 20-unit box. */
export function panelIcon(doc: Document, name: PanelIconName): SVGSVGElement {
  const svg = drawIcon(doc, name, ICONS[name]);
  svg.setAttribute('viewBox', '0 0 20 20');
  return svg;
}
