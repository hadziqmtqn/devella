import {
  array,
  boolean,
  type Check,
  type Issue,
  index,
  literal,
  nullable,
  number,
  object,
  optional,
  record,
  string,
  tagged,
  tuple,
} from './check';
import type {
  Asset,
  BaseElement,
  Binding,
  Document,
  Element,
  HighlightElement,
  ImageElement,
  NoteElement,
  ShapeElement,
  Sheet,
  StickerElement,
  StrokeElement,
  TableElement,
  TapeElement,
  TextElement,
  TextStyle,
  TodoElement,
} from './types';

/** Thrown when a document can't be loaded. `issues` lists every problem found. */
export class DocumentError extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: Issue[]) {
    const shown = issues.slice(0, 5).map((issue) => `  ${issue.path}: ${issue.message}`);
    const more = issues.length > 5 ? [`  …and ${issues.length - 5} more`] : [];
    super(['Invalid Devella document:', ...shown, ...more].join('\n'));
    this.name = 'DocumentError';
    this.issues = issues;
  }
}

const canvasTemplate = literal('blank', 'lined', 'grid', 'dot');
const sloppiness = literal('neat', 'hand');
const checkStyle = optional(literal('bullet', 'box'));
const point2 = tuple<[number, number]>(number, number);

const textStyle = object<TextStyle>({
  font: string,
  fontSize: number,
  color: string,
  align: literal('left', 'center', 'right'),
  lineHeight: number,
  highlight: optional(nullable(string)),
  natural: optional(boolean),
  ruled: optional(number),
});

const base: { [K in keyof BaseElement]-?: Check<BaseElement[K]> } = {
  id: string,
  parentId: nullable(string),
  x: number,
  y: number,
  rotation: number,
  z: number,
  locked: boolean,
  groupId: optional(string),
};

const lineHead = optional(literal('none', 'arrow', 'one', 'many', 'one-or-many'));
const binding = optional(object<Binding>({ elementId: string, row: optional(index) }));

const element = tagged<Element, 'type'>('type', {
  text: object<TextElement>({
    ...base,
    type: literal('text'),
    text: string,
    style: textStyle,
    width: number,
    autoWidth: boolean,
    checkStyle,
  }),
  note: object<NoteElement>({
    ...base,
    type: literal('note'),
    text: string,
    style: textStyle,
    width: number,
    minHeight: number,
    color: string,
    padding: number,
    checkStyle,
    pinned: optional(boolean),
  }),
  todo: object<TodoElement>({
    ...base,
    type: literal('todo'),
    title: string,
    items: array(object<{ text: string; done: boolean }>({ text: string, done: boolean })),
    width: number,
    color: string,
    style: textStyle,
    checkStyle,
  }),
  table: object<TableElement>({
    ...base,
    type: literal('table'),
    cells: array(array(string)),
    colWidths: array(number),
    header: boolean,
    headerFill: string,
    stroke: string,
    strokeStyle: sloppiness,
    seed: number,
    style: textStyle,
  }),
  shape: object<ShapeElement>({
    ...base,
    type: literal('shape'),
    shape: literal('rect', 'ellipse', 'diamond', 'line', 'arrow', 'star'),
    width: number,
    height: number,
    stroke: string,
    fill: nullable(string),
    fillStyle: optional(literal('solid', 'hachure', 'cross', 'dots')),
    edges: optional(literal('sharp', 'round')),
    strokeStyle: sloppiness,
    wobble: number,
    seed: number,
    strokeDash: optional(literal('solid', 'dashed', 'dotted')),
    route: optional(literal('straight', 'curve', 'elbow', 'smooth')),
    bend: optional(number),
    startHead: lineHead,
    endHead: lineHead,
    startBinding: binding,
    endBinding: binding,
    axis: optional(literal('x', 'y')),
    startEdge: optional(number),
    endEdge: optional(number),
    label: optional(
      object<NonNullable<ShapeElement['label']>>({
        text: string,
        style: textStyle,
        verticalAlign: literal('top', 'middle'),
      }),
    ),
  }),
  highlight: object<HighlightElement>({
    ...base,
    type: literal('highlight'),
    color: string,
    size: number,
    opacity: number,
    points: array(point2),
  }),
  tape: object<TapeElement>({
    ...base,
    type: literal('tape'),
    color: string,
    size: number,
    pattern: literal('plain', 'stripes', 'dots', 'grid'),
    seed: number,
    cover: optional(boolean),
    points: tuple<[[number, number], [number, number]]>(point2, point2),
  }),
  sticker: object<StickerElement>({
    ...base,
    type: literal('sticker'),
    name: string,
    width: number,
    height: number,
  }),
  stroke: object<StrokeElement>({
    ...base,
    type: literal('stroke'),
    tool: literal('pen', 'marker'),
    color: string,
    size: number,
    points: array(tuple<[number, number, number]>(number, number, number)),
  }),
  image: object<ImageElement>({
    ...base,
    type: literal('image'),
    assetId: string,
    width: number,
    height: number,
    caption: optional(
      object<NonNullable<ImageElement['caption']>>({ text: string, style: textStyle }),
    ),
    tint: optional(nullable(string)),
  }),
});

const sheet = object<Sheet>({
  id: string,
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  size: optional(literal('a3', 'a4', 'a5', 'b5', 'letter', 'legal', 'folio', 'square', 'custom')),
  orientation: optional(literal('portrait', 'landscape')),
  paper: object<Sheet['paper']>({
    color: string,
    template: literal('blank', 'lined', 'grid', 'dot', 'cornell', 'daily', 'weekly', 'cover'),
    spacing: number,
    lineColor: string,
    texture: optional(literal('grain')),
  }),
  cover: optional(
    object<NonNullable<Sheet['cover']>>({
      color: string,
      pattern: literal('plain', 'linen', 'dots', 'stripes'),
    }),
  ),
  order: number,
});

const asset = object<Asset>({
  id: string,
  kind: literal('raster', 'svg'),
  mime: string,
  width: number,
  height: number,
  bytes: number,
  name: string,
  store: literal('local', 'vault', 'proxy'),
  ref: string,
  monochrome: optional(boolean),
  source: optional(
    object<NonNullable<Asset['source']>>({
      pack: string,
      icon: string,
      version: string,
      license: string,
    }),
  ),
});

const documentCheck = object<Document>({
  schemaVersion: literal(2),
  id: string,
  title: string,
  layout: object<Document['layout']>({
    mode: literal('free', 'notebook'),
    notebookGap: number,
  }),
  viewport: object<Document['viewport']>({ x: number, y: number, zoom: number }),
  canvas: object<Document['canvas']>({ color: nullable(string), template: canvasTemplate }),
  sheets: array(sheet),
  elements: array(element),
  assets: record(asset),
  favColors: optional(array(string)),
});

/** Checks that `value` is a valid schema-2 document. Throws a DocumentError listing every problem. */
export function validateDocument(value: unknown): Document {
  const issues: Issue[] = [];
  if (documentCheck(value, '', issues)) {
    checkReferences(value as Document, issues);
  }
  if (issues.length > 0) throw new DocumentError(issues);
  return value as Document;
}

// What the types can't say: ids are unique and every reference points at something that exists.
function checkReferences(doc: Document, issues: Issue[]): void {
  const sheetIds = new Set<string>();
  doc.sheets.forEach((s, i) => {
    if (sheetIds.has(s.id))
      issues.push({ path: `sheets[${i}].id`, message: `duplicate id "${s.id}"` });
    sheetIds.add(s.id);
  });

  const elements = new Map<string, Element>();
  doc.elements.forEach((el, i) => {
    if (elements.has(el.id))
      issues.push({ path: `elements[${i}].id`, message: `duplicate id "${el.id}"` });
    else elements.set(el.id, el);
  });

  doc.elements.forEach((el, i) => {
    if (el.parentId !== null && !sheetIds.has(el.parentId)) {
      issues.push({
        path: `elements[${i}].parentId`,
        message: `no sheet with id "${el.parentId}"`,
      });
    }
    if (el.type !== 'shape') return;
    for (const end of ['startBinding', 'endBinding'] as const) {
      const bound = el[end];
      if (!bound) continue;
      const target = elements.get(bound.elementId);
      if (!target) {
        issues.push({
          path: `elements[${i}].${end}.elementId`,
          message: `no element with id "${bound.elementId}"`,
        });
        continue;
      }
      const problem = bound.row === undefined ? null : rowProblem(target, bound.row);
      if (problem) issues.push({ path: `elements[${i}].${end}.row`, message: problem });
    }
  });

  for (const [key, a] of Object.entries(doc.assets)) {
    if (a.id !== key)
      issues.push({ path: `assets.${key}.id`, message: `does not match its key "${key}"` });
  }
}

// A line end may only attach to a body row of a table that has that row.
function rowProblem(target: Element, row: number): string | null {
  if (target.type !== 'table') return `"${target.id}" is a ${target.type}, not a table`;
  const rows = target.cells.length;
  if (rows === 0) return `table "${target.id}" has no rows`;
  if (row >= rows) return `table "${target.id}" has no row ${row} (rows 0 to ${rows - 1})`;
  if (row === 0 && target.header) return `row 0 of table "${target.id}" is its header`;
  return null;
}
