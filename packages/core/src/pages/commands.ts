// Changing pages: adding, removing and reordering them, their size and paper, the canvas and the
// layout mode. Draft functions, so each runs inside a store change.

import type { CanvasTemplate, PaperTemplate, Sheet } from '../model';
import { newId } from '../model';
import { duplicateElements } from '../selection/duplicate';
import type { Draft, Frozen } from '../store';
import { FREE_LAYOUT_GAP, type LayoutMode, pageOrder, rowRight } from './layout';
import {
  COVER,
  normalizeSize,
  type Orientation,
  PAPER_COLOR,
  type PaperSizeInput,
  paperDefaults,
  paperSize,
  sheetSize,
} from './paper';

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

/**
 * Copies page `id` and the blocks on it, which keep their places on the page, as a new last page
 * named `name`: in free layout right of the last page's row. Lines between copied blocks stay
 * attached. Returns the new page's id, or null when there is no such page.
 */
export function duplicateSheet(draft: Draft, id: string, name: string): string | null {
  const sheet = draft.sheet(id);
  if (!sheet) return null;
  const doc = draft.document;
  const pages = pageOrder(doc);
  const last = pages.at(-1) as Frozen<Sheet>;
  const copy = structuredClone(sheet) as Sheet;
  copy.id = newId('sh');
  copy.name = name;
  copy.x = rowRight(doc, last) + FREE_LAYOUT_GAP;
  copy.y = last.y;
  copy.order = pages.length;
  draft.addSheet(copy);
  renumber(draft, [...pages.map((s) => s.id), copy.id]);
  const blocks = doc.elements.filter((el) => el.parentId === id).map((el) => el.id);
  duplicateElements(draft, blocks, 0, copy.id);
  return copy.id;
}

/** Renames page `id`. Spaces around `name` are dropped; an empty name changes nothing. */
export function renameSheet(draft: Draft, id: string, name: string): boolean {
  const next = typeof name === 'string' ? name.trim() : '';
  if (!next || !draft.sheet(id)) return false;
  return draft.updateSheet(id, (edit) => {
    edit.name = next;
  });
}

/**
 * Moves page `id` so its top-left corner is at `to` (free layout; the blocks on it move with it,
 * as they are placed relative to it). False in notebook layout, which places pages itself, or
 * when the page is already there.
 */
export function moveSheet(draft: Draft, id: string, to: { x: number; y: number }): boolean {
  const sheet = draft.sheet(id);
  if (!sheet || draft.document.layout.mode !== 'free') return false;
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) return false;
  const x = Math.round(to.x * 100) / 100;
  const y = Math.round(to.y * 100) / 100;
  if (sheet.x === x && sheet.y === y) return false;
  return draft.updateSheet(id, (edit) => {
    edit.x = x;
    edit.y = y;
  });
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
 * In notebook layout only the order changes. A cover that is the first page stays first: it does
 * not move and no page moves before it.
 */
export function reorderSheet(draft: Draft, id: string, index: number): boolean {
  const doc = draft.document;
  const before = pageOrder(doc);
  const sheet = before.find((s) => s.id === id);
  if (!sheet) return false;
  // A cover stays the first page (see cover.ts).
  const cover = before[0]?.paper.template === 'cover';
  if (cover && sheet === before[0]) return false;
  const after = before.filter((s) => s !== sheet);
  const min = cover ? 1 : 0;
  after.splice(Math.max(min, Math.min(Math.trunc(index), after.length)), 0, sheet);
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
> & {
  /** `'grain'` for the Grain texture; `null` for smooth paper. */
  texture?: Sheet['paper']['texture'] | null;
};

/**
 * Changes a page's paper. A new template brings its own line spacing and colour unless `change`
 * gives them.
 */
export function setSheetPaper(draft: Draft, id: string, change: PaperChange): boolean {
  const sheet = draft.sheet(id);
  if (!sheet) return false;
  const { texture, ...rest } = change;
  return draft.updateSheet(id, (edit) => {
    const template = rest.template ?? edit.paper.template;
    const defaults = template !== edit.paper.template ? paperDefaults(template) : undefined;
    edit.paper = {
      ...edit.paper,
      ...defaults,
      ...definedOnly(rest),
    };
    if (texture === null) delete edit.paper.texture;
    else if (texture !== undefined) edit.paper.texture = texture;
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

/** Longest document title kept, characters. */
export const MAX_TITLE_LENGTH = 200;

/**
 * Renames the document. Spaces around `title` are dropped and it is cut to `MAX_TITLE_LENGTH`;
 * an empty title, or the same one, changes nothing.
 */
export function setTitle(draft: Draft, title: string): boolean {
  const next = typeof title === 'string' ? title.trim().slice(0, MAX_TITLE_LENGTH).trim() : '';
  if (!next || next === draft.document.title) return false;
  draft.set('title', next);
  return true;
}

/** Switches between free layout and notebook layout. */
export function setLayoutMode(draft: Draft, mode: LayoutMode): void {
  draft.set('layout', { ...draft.document.layout, mode });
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
