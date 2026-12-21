// The toolbar's icons, from the prototype: 24 × 24, stroked with the text colour (the CSS sets
// fill, stroke and width). Built with `createElementNS`, never from markup.

const SVG = 'http://www.w3.org/2000/svg';

/** One part of an icon, in its 24 × 24 box. */
export type IconShape =
  | ['path', string]
  | ['dashed', string]
  | ['rect', number, number, number, number, number]
  | ['circle', number, number, number]
  | ['ellipse', number, number, number, number]
  /** A rounded rectangle filled with the text colour (a solid fill swatch). */
  | ['solid', number, number, number, number, number]
  /** A dot filled with the text colour. */
  | ['dot', number, number, number];

export type IconName =
  | 'select'
  | 'lasso'
  | 'hand'
  | 'text'
  | 'note'
  | 'pen'
  | 'eraser'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'insert'
  | 'todo'
  | 'page-add'
  | 'minus'
  | 'fit'
  | 'canvas'
  | 'more'
  | 'table'
  | 'image'
  | 'sticker'
  | 'washi'
  | 'library'
  | 'sidebar'
  | 'cover'
  | 'plus'
  | 'search'
  | 'up'
  | 'down'
  | 'close'
  | 'export'
  | 'undo'
  | 'redo'
  | 'keyboard'
  | 'trash';

const ICONS: Readonly<Record<IconName, readonly IconShape[]>> = {
  select: [['path', 'M6.3 4.2 18 11l-5 1.5-2.5 5.1z']],
  lasso: [
    ['dashed', 'M12 4.6c-4.4 0-8 2.3-8 5.1s3.6 5.1 8 5.1 8-2.3 8-5.1-3.6-5.1-8-5.1z'],
    ['path', 'M8.4 14.2c-.7 1.2-.4 2.6.8 3.3 1.1.7 1.3 1.8.5 2.9'],
  ],
  // An open hand: four fingers, the palm and the thumb.
  hand: [
    ['path', 'M8.5 12V5.8a1.5 1.5 0 0 1 3 0V11'],
    ['path', 'M11.5 11V4.5a1.5 1.5 0 0 1 3 0V11'],
    ['path', 'M14.5 11V6a1.5 1.5 0 0 1 3 0v5'],
    [
      'path',
      'M17.5 11V8.5a1.5 1.5 0 0 1 3 0v5c0 4.1-3 7-7 7-2.6 0-4.2-1-5.6-2.8l-3-3.9a1.6 1.6 0 0 1 2.5-2L8.5 14',
    ],
  ],
  text: [
    ['rect', 3.8, 3.8, 16.4, 16.4, 4],
    ['path', 'M8.6 16.2 12 7.8l3.4 8.4M9.9 13.1h4.2'],
  ],
  note: [
    [
      'path',
      'M5.5 4h13A1.5 1.5 0 0 1 20 5.5V14l-6 6H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z',
    ],
    ['path', 'M20 14h-4.5a1.5 1.5 0 0 0-1.5 1.5V20'],
    ['path', 'M8 8.5h8M8 11.5h5'],
  ],
  pen: [
    ['path', 'M16.6 4.3a2.2 2.2 0 0 1 3.1 3.1L9.2 17.9l-4.4 1.2 1.2-4.4z'],
    ['path', 'M14.9 6l3.1 3.1'],
  ],
  eraser: [
    ['path', 'M9 19.8h11'],
    ['path', 'M4.7 14.2l8.1-8.1a2 2 0 0 1 2.8 0l3.3 3.3a2 2 0 0 1 0 2.8l-7.9 7.9H9.2z'],
    ['path', 'M8.6 10.3l6.1 6.1'],
  ],
  highlighter: [
    ['path', 'M15.2 3.9l4.9 4.9-7.2 7.2H8v-4.9z'],
    ['path', 'M8 16l-3 3h4.6'],
    ['path', 'M11.6 8.5l3.9 3.9'],
  ],
  rect: [['rect', 4, 6, 16, 12, 3]],
  ellipse: [['ellipse', 12, 12, 8.2, 6.4]],
  diamond: [
    [
      'path',
      'M11 4.4a1.4 1.4 0 0 1 2 0l6.6 6.6a1.4 1.4 0 0 1 0 2L13 19.6a1.4 1.4 0 0 1-2 0L4.4 13a1.4 1.4 0 0 1 0-2z',
    ],
  ],
  line: [['path', 'M5.5 18.5 18.5 5.5']],
  arrow: [['path', 'M5.5 18.5 18.5 5.5M10.5 5.5h8v8']],
  insert: [
    ['rect', 4, 4, 16, 16, 4.5],
    ['path', 'M12 8.4v7.2M8.4 12h7.2'],
  ],
  todo: [
    ['circle', 6.3, 6.8, 2.5],
    ['path', 'M5.2 6.9l.9.9 1.5-1.7'],
    ['circle', 6.3, 12.5, 2.5],
    ['circle', 6.3, 18.2, 2.5],
    ['path', 'M11.5 6.8h8.3M11.5 12.5h8.3M11.5 18.2h8.3'],
  ],
  table: [
    ['rect', 3.5, 4.5, 17, 15, 3],
    ['path', 'M3.5 9.5h17M3.5 14.5h17M9.2 9.5v10M14.8 9.5v10'],
  ],
  image: [
    ['rect', 3.8, 5, 16.4, 14, 3],
    ['circle', 9, 10, 1.6],
    ['path', 'M5 17.2l4.3-4.2 3 3 2.6-2.6 4.1 4'],
  ],
  sticker: [
    ['path', 'M5 4.5h14a.5.5 0 0 1 .5.5v8.6l-5.9 5.9H5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5z'],
    ['path', 'M19.5 13.6h-4.4a1.5 1.5 0 0 0-1.5 1.5v4.4'],
    ['circle', 9.5, 10, 0.9],
    ['circle', 14.5, 10, 0.9],
  ],
  washi: [
    ['path', 'M3.8 10.2l14.6-4.6 1.8 5.9-14.6 4.6z'],
    ['path', 'M7.6 9l1.8 5.9M11.4 7.8l1.8 5.9M15.2 6.6l1.8 5.9'],
  ],
  // Insert → Library: books on a shelf.
  library: [
    ['rect', 4.5, 5, 3.6, 14, 1],
    ['rect', 9.6, 5, 3.6, 14, 1],
    ['path', 'M15.2 6.5l3.4-.9 2.6 12.8-3.4.9z'],
  ],
  // The Pages panel and the find bar.
  sidebar: [
    ['rect', 3.5, 5, 17, 14, 3],
    ['path', 'M9.5 5v14'],
  ],
  cover: [
    ['rect', 5.5, 3.5, 13, 17, 2],
    ['path', 'M15.5 3.5v17'],
    ['rect', 8, 8, 5, 3, 0.6],
  ],
  plus: [['path', 'M12 5.5v13M5.5 12h13']],
  minus: [['path', 'M6 12h12']],
  // Show all: four corners.
  fit: [['path', 'M4.5 9V4.5H9M19.5 9V4.5H15M4.5 15v4.5H9M19.5 15v4.5H15']],
  // Canvas background: a grid in a rounded square.
  canvas: [
    ['rect', 4, 4, 16, 16, 3.5],
    ['path', 'M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'],
  ],
  search: [
    ['circle', 10.5, 10.5, 5.5],
    ['path', 'M14.6 14.6 19 19'],
  ],
  up: [['path', 'M6.5 14.5 12 9l5.5 5.5']],
  down: [['path', 'M6.5 9.5 12 15l5.5-5.5']],
  close: [['path', 'M7 7l10 10M17 7 7 17']],
  // The export button: a tray with an arrow out of it.
  export: [
    ['path', 'M12 14.5V4.5M8 8.5l4-4 4 4'],
    ['path', 'M5 13.5v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4'],
  ],
  // Add page: a sheet with a folded corner and a plus (the prototype's Page button).
  'page-add': [
    ['path', 'M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5z'],
    ['path', 'M14 3.5v4h4'],
    ['path', 'M12 11v6M9 14h6'],
  ],
  // More: three dots in a circle.
  more: [
    ['circle', 12, 12, 8.6],
    ['dot', 8.2, 12, 1.2],
    ['dot', 12, 12, 1.2],
    ['dot', 15.8, 12, 1.2],
  ],
  // The More menu's Keyboard shortcuts and Clear all elements (the prototype's, 11 Dec).
  keyboard: [
    ['rect', 3, 6, 18, 12, 2.5],
    ['path', 'M7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8 14h8'],
  ],
  trash: [
    ['path', 'M4.5 7h15'],
    ['path', 'M9.5 7V5.2c0-.7.5-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2V7'],
    ['path', 'M6.5 7l.8 11.3c.1.9.8 1.7 1.8 1.7h5.8c1 0 1.7-.8 1.8-1.7L17.5 7'],
  ],
  undo: [
    ['path', 'M9 14 4 9l5-5'],
    ['path', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  ],
  redo: [
    ['path', 'M15 14l5-5-5-5'],
    ['path', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
  ],
};

/** A new `<svg>` for icon `name`, hidden from assistive technology (its button has a label). */
export function icon(doc: Document, name: IconName): SVGSVGElement {
  return drawIcon(doc, name, ICONS[name]);
}

/** A new `<svg>` named `name` drawn from `shapes` (other UI parts keep icon sets of their own). */
export function drawIcon(doc: Document, name: string, shapes: readonly IconShape[]): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg') as SVGSVGElement;
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-icon', name);
  for (const shape of shapes) svg.append(part(doc, shape));
  return svg;
}

function part(doc: Document, shape: IconShape): SVGElement {
  const [kind] = shape;
  const tag =
    kind === 'dashed' ? 'path' : kind === 'solid' ? 'rect' : kind === 'dot' ? 'circle' : kind;
  const el = doc.createElementNS(SVG, tag) as SVGElement;
  const set = (attrs: Record<string, string | number>) => {
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  };
  if (shape[0] === 'path') set({ d: shape[1] });
  else if (shape[0] === 'dashed') set({ d: shape[1], 'stroke-dasharray': '2.6 2.3' });
  else if (shape[0] === 'rect') {
    set({ x: shape[1], y: shape[2], width: shape[3], height: shape[4], rx: shape[5] });
  } else if (shape[0] === 'solid') {
    set({ x: shape[1], y: shape[2], width: shape[3], height: shape[4], rx: shape[5] });
    set({ fill: 'currentColor', 'fill-opacity': 0.85 });
  } else if (shape[0] === 'circle') set({ cx: shape[1], cy: shape[2], r: shape[3] });
  else if (shape[0] === 'dot') {
    set({ cx: shape[1], cy: shape[2], r: shape[3], fill: 'currentColor', stroke: 'none' });
  } else set({ cx: shape[1], cy: shape[2], rx: shape[3], ry: shape[4] });
  return el;
}
