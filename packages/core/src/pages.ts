// Pages (sheets): paper sizes, adding and reordering, paper and canvas settings, and where each
// page sits in free and notebook layout. Runs without a DOM; the editor wires it to the store.

import type { Translate } from './i18n';
import type { CanvasTemplate, Document, PaperSize, PaperTemplate, Sheet } from './model';
import { newId } from './model';
import type { DocumentStore, Draft, Frozen } from './store';

/** A paper size with fixed dimensions (every `PaperSize` except `custom`). */
export type PaperSizeName = Exclude<PaperSize, 'custom'>;
/** `'a4'`, `'A4'` and `'Letter'` all work: the spec writes sizes the way people say them. */
export type PaperSizeInput = PaperSizeName | Uppercase<PaperSizeName> | Capitalize<PaperSizeName>;
export type Orientation = NonNullable<Sheet['orientation']>;
export type LayoutMode = Document['layout']['mode'];

const MM = 96 / 25.4;

/** Portrait width and height in millimetres, from the spec's "Halaman dan ukuran kertas". */
export const PAPER_SIZES_MM: Readonly<Record<PaperSizeName, readonly [number, number]>> = {
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  b5: [176, 250],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  folio: [215, 330],
  square: [210, 210],
};

/** Gap between pages placed side by side in free layout, as in the prototype. */
export const FREE_LAYOUT_GAP = 90;

/** Width and height in px at 96 px per inch (zoom 1), rounded like the spec's table. */
export function paperSize(
  size: PaperSizeInput,
  orientation: Orientation = 'portrait',
): { width: number; height: number } {
  const [a, b] = PAPER_SIZES_MM[normalizeSize(size)].map((mm) => Math.round(mm * MM)) as [
    number,
    number,
  ];
  const short = Math.min(a, b);
  const long = Math.max(a, b);
  return orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

/**
 * A sheet's size and orientation. Both fields are optional in the document; when missing they
 * come from the width and height (within 1 px of a known size), or `custom`.
 */
export function sheetSize(sheet: Frozen<Sheet>): { size: PaperSize; orientation: Orientation } {
  if (sheet.size) {
    return {
      size: sheet.size,
      orientation: sheet.orientation ?? (sheet.width > sheet.height ? 'landscape' : 'portrait'),
    };
  }
  for (const size of Object.keys(PAPER_SIZES_MM) as PaperSizeName[]) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const p = paperSize(size, orientation);
      if (Math.abs(p.width - sheet.width) <= 1 && Math.abs(p.height - sheet.height) <= 1) {
        return { size, orientation };
      }
    }
  }
  return { size: 'custom', orientation: sheet.width > sheet.height ? 'landscape' : 'portrait' };
}

const RULED = new Set<PaperTemplate>(['lined', 'cornell', 'daily', 'weekly']);

/** Line spacing and colour a paper template starts with (the prototype's values). */
export function paperDefaults(template: PaperTemplate): { spacing: number; lineColor: string } {
  return RULED.has(template)
    ? { spacing: 32, lineColor: '#d6e0ef' }
    : { spacing: 24, lineColor: '#e2e5ee' };
}

const PAPER_COLOR = '#fffdf9';
const COVER = { color: '#2f4a6d', pattern: 'linen' } as const;

/** Pages in page order: by `order`, ties kept in list order. */
export function pageOrder(doc: Frozen<Document>): Frozen<Sheet>[] {
  return doc.sheets
    .map((sheet, i) => ({ sheet, i }))
    .sort((a, b) => a.sheet.order - b.sheet.order || a.i - b.i)
    .map(({ sheet }) => sheet);
}

export interface SheetOrigin {
  x: number;
  y: number;
}

const origins = new WeakMap<object, { layout: unknown; map: Map<string, SheetOrigin> }>();

/**
 * Where each sheet's top-left corner is drawn. Free layout uses the sheet's own `x`, `y`.
 * Notebook layout stacks pages top to bottom in page order, `layout.notebookGap` apart, centred
 * on one column; `x`, `y` are kept for when the document goes back to free layout.
 */
export function sheetOrigins(doc: Frozen<Document>): ReadonlyMap<string, SheetOrigin> {
  const cached = origins.get(doc.sheets);
  if (cached && cached.layout === doc.layout) return cached.map;
  const map = new Map<string, SheetOrigin>();
  if (doc.layout.mode === 'notebook') {
    const pages = pageOrder(doc);
    const column = Math.max(0, ...pages.map((s) => s.width));
    let y = 0;
    for (const sheet of pages) {
      map.set(sheet.id, { x: (column - sheet.width) / 2, y });
      y += sheet.height + doc.layout.notebookGap;
    }
  } else {
    for (const sheet of doc.sheets) map.set(sheet.id, { x: sheet.x, y: sheet.y });
  }
  origins.set(doc.sheets, { layout: doc.layout, map });
  return map;
}

export interface AddSheetOptions {
  /** Default: the paper of the `like` page (a cover becomes `blank`), or `blank`. */
  template?: PaperTemplate;
  /** Default: the size of the `like` page, or A4. */
  size?: PaperSizeInput;
  /** Default: the orientation of the `like` page, or portrait. Square is always portrait. */
  orientation?: Orientation;
  /** Default `Page n`. */
  name?: string;
  /** The page whose size and paper a new page copies. Default: the last page. */
  like?: string;
  /** Position in free layout. Default: right of the last page's row. */
  x?: number;
  y?: number;
}

/** Adds a page after the last one. Returns its id. */
export function addSheet(draft: Draft, options: AddSheetOptions & { name: string }): string {
  const doc = draft.document;
  const pages = pageOrder(doc);
  const last = pages.at(-1);
  const like = (options.like === undefined ? undefined : draft.sheet(options.like)) ?? last;
  const current = like ? sheetSize(like) : undefined;

  const size =
    options.size !== undefined
      ? normalizeSize(options.size)
      : current && current.size !== 'custom'
        ? current.size
        : 'a4';
  const orientation =
    size === 'square' ? 'portrait' : (options.orientation ?? current?.orientation ?? 'portrait');
  const { width, height } = paperSize(size, orientation);

  const likeTemplate = like?.paper.template;
  const template =
    options.template ??
    (likeTemplate === undefined || likeTemplate === 'cover' ? 'blank' : likeTemplate);
  const paper: Sheet['paper'] =
    like && template === like.paper.template && options.template === undefined
      ? { ...like.paper }
      : { color: like?.paper.color ?? PAPER_COLOR, template, ...paperDefaults(template) };

  const sheet: Sheet = {
    id: newId('sh'),
    name: options.name,
    x: options.x ?? (last ? rowRight(doc, last) + FREE_LAYOUT_GAP : 0),
    y: options.y ?? last?.y ?? 0,
    width,
    height,
    size,
    orientation,
    paper,
    order: pages.length,
  };
  if (template === 'cover') sheet.cover = { ...COVER };
  draft.addSheet(sheet);
  renumber(draft, [...pages.map((s) => s.id), sheet.id]);
  return sheet.id;
}

/** Removes a page and everything on it. */
export function removeSheet(draft: Draft, id: string): boolean {
  if (!draft.sheet(id)) return false;
  draft.removeSheets([id]);
  renumber(
    draft,
    pageOrder(draft.document).map((s) => s.id),
  );
  return true;
}

/**
 * Moves a page to `index` in page order. In free layout the pages also trade places: a single row
 * is laid out again left to right with a fixed gap; scattered pages take each other's positions.
 * In notebook layout only the order changes.
 */
export function reorderSheet(draft: Draft, id: string, index: number): boolean {
  const doc = draft.document;
  const before = pageOrder(doc);
  const sheet = before.find((s) => s.id === id);
  if (!sheet) return false;
  const after = before.filter((s) => s !== sheet);
  after.splice(Math.max(0, Math.min(Math.trunc(index), after.length)), 0, sheet);
  if (after.every((s, i) => s === before[i])) return false;

  if (doc.layout.mode === 'free') {
    const first = before[0] as Frozen<Sheet>;
    if (before.every((s) => Math.abs(s.y - first.y) < 1)) {
      let x = Math.min(...before.map((s) => s.x));
      for (const s of after) {
        const at = x;
        draft.updateSheet(s.id, (edit) => {
          edit.x = at;
        });
        x += s.width + FREE_LAYOUT_GAP;
      }
    } else {
      after.forEach((s, i) => {
        const slot = before[i] as Frozen<Sheet>;
        draft.updateSheet(s.id, (edit) => {
          edit.x = slot.x;
          edit.y = slot.y;
        });
      });
    }
  }
  renumber(
    draft,
    after.map((s) => s.id),
  );
  return true;
}

/**
 * Changes a page's paper size and/or orientation. Blocks keep their place from the page's top-left
 * corner. In free layout, pages to the right in the same row move so their gap stays the same.
 */
export function setSheetSize(
  draft: Draft,
  id: string,
  change: { size?: PaperSizeInput; orientation?: Orientation },
): boolean {
  const sheet = draft.sheet(id);
  if (!sheet) return false;
  const current = sheetSize(sheet);
  const size = change.size === undefined ? current.size : normalizeSize(change.size);
  const orientation = size === 'square' ? 'portrait' : (change.orientation ?? current.orientation);

  let width: number;
  let height: number;
  if (size === 'custom') {
    // Only the orientation can change: turn the page.
    const short = Math.min(sheet.width, sheet.height);
    const long = Math.max(sheet.width, sheet.height);
    width = orientation === 'landscape' ? long : short;
    height = orientation === 'landscape' ? short : long;
  } else {
    ({ width, height } = paperSize(size, orientation));
  }

  const dw = width - sheet.width;
  if (dw !== 0) {
    const oldRight = sheet.x + sheet.width;
    const bottom = sheet.y + Math.max(sheet.height, height);
    for (const other of draft.document.sheets) {
      if (other.id === id || other.x < oldRight - 1) continue;
      if (other.y < bottom && other.y + other.height > sheet.y) {
        draft.updateSheet(other.id, (edit) => {
          edit.x += dw;
        });
      }
    }
  }
  return draft.updateSheet(id, (edit) => {
    edit.width = width;
    edit.height = height;
    edit.size = size;
    edit.orientation = orientation;
  });
}

export type PaperChange = Partial<
  Pick<Sheet['paper'], 'template' | 'color' | 'spacing' | 'lineColor'>
>;

/**
 * Changes a page's paper. A new template brings its own line spacing and colour unless `change`
 * gives them.
 */
export function setSheetPaper(draft: Draft, id: string, change: PaperChange): boolean {
  const sheet = draft.sheet(id);
  if (!sheet) return false;
  return draft.updateSheet(id, (edit) => {
    const template = change.template ?? edit.paper.template;
    const defaults = template !== edit.paper.template ? paperDefaults(template) : undefined;
    edit.paper = {
      ...edit.paper,
      ...defaults,
      ...definedOnly(change),
    };
    if (template === 'cover' && !edit.cover) edit.cover = { ...COVER };
  });
}

/** Changes the canvas background: `color: null` follows the theme. */
export function setCanvas(
  draft: Draft,
  change: { color?: string | null; template?: CanvasTemplate },
): void {
  draft.set('canvas', { ...draft.document.canvas, ...definedOnly(change) });
}

/** Switches between free layout and notebook layout. */
export function setLayoutMode(draft: Draft, mode: LayoutMode): void {
  draft.set('layout', { ...draft.document.layout, mode });
}

/** The page methods of the editor. Each call that changes something is one undo step. */
export interface PageCommands {
  /** Adds a page after the last one and returns its id. */
  addSheet(options?: AddSheetOptions): string;
  /** Removes a page and the blocks on it. */
  removeSheet(id: string): boolean;
  /** Moves a page to `index` (0 is first) in page order. */
  reorderSheet(id: string, index: number): boolean;
  setSheetSize(id: string, change: { size?: PaperSizeInput; orientation?: Orientation }): boolean;
  setSheetPaper(id: string, change: PaperChange): boolean;
  /** Canvas background template and colour; `color: null` follows the theme. */
  setCanvas(change: { color?: string | null; template?: CanvasTemplate }): boolean;
  setLayoutMode(mode: LayoutMode): boolean;
}

export function createPageCommands(store: DocumentStore, t: Translate): PageCommands {
  return {
    addSheet(options = {}) {
      let id = '';
      store.change((draft) => {
        const name = options.name ?? t('page.name', { number: draft.document.sheets.length + 1 });
        id = addSheet(draft, { ...options, name });
      });
      return id;
    },
    removeSheet: (id) => store.change((draft) => removeSheet(draft, id)),
    reorderSheet: (id, index) => store.change((draft) => reorderSheet(draft, id, index)),
    setSheetSize: (id, change) => store.change((draft) => setSheetSize(draft, id, change)),
    setSheetPaper: (id, change) => store.change((draft) => setSheetPaper(draft, id, change)),
    setCanvas: (change) => store.change((draft) => setCanvas(draft, change)),
    setLayoutMode: (mode) => store.change((draft) => setLayoutMode(draft, mode)),
  };
}

function normalizeSize(size: string): PaperSizeName {
  const key = size.toLowerCase();
  if (!Object.hasOwn(PAPER_SIZES_MM, key)) throw new RangeError(`Unknown paper size "${size}"`);
  return key as PaperSizeName;
}

// The right edge of the row `sheet` is in: pages whose height overlaps it.
function rowRight(doc: Frozen<Document>, sheet: Frozen<Sheet>): number {
  let right = sheet.x + sheet.width;
  for (const other of doc.sheets) {
    if (other.y < sheet.y + sheet.height && other.y + other.height > sheet.y) {
      right = Math.max(right, other.x + other.width);
    }
  }
  return right;
}

// Page order is both the list order and `order` (0, 1, 2…), so drawing and notebook agree.
function renumber(draft: Draft, ids: string[]): void {
  draft.setSheetOrder(ids);
  ids.forEach((id, order) => {
    draft.updateSheet(id, (edit) => {
      edit.order = order;
    });
  });
}

function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
