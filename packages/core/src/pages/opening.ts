// Where the editor opens (the prototype's opening view, 10 Dec): on the first page, under the
// toolbar, with room for its name above it; not the whole board. Only a document that was never
// looked at gets it: a saved view wins.

import { clampZoom, type Viewport } from '../input/viewport';
import type { Document } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store';
import { pageOrder, sheetBox } from './layout';

/** Space kept clear for the toolbar above and the corners' bars below, px. */
const SIDES = 80;
const TOP = 80;
const BELOW = 70;
/** The page name drawn over each page, px at 100%. */
const LABEL = 30;
/** The page is not shrunk past this to fit its height (a tall page then runs off the bottom). */
const MIN_FIT = 0.6;

/** The view of `page` (a world box) in a `width` × `height` canvas. */
export function openingViewport(page: Box, width: number, height: number): Viewport {
  const aw = width - SIDES;
  const ah = height - TOP - BELOW;
  const tall = page.height + LABEL;
  const zoom = clampZoom(Math.min(1, aw / page.width, Math.max(ah / tall, MIN_FIT)));
  const x = (width - page.width * zoom) / 2 - page.x * zoom;
  const top = tall * zoom <= ah ? TOP + (ah - tall * zoom) / 2 : TOP;
  return { x, y: top + LABEL * zoom - page.y * zoom, zoom };
}

/** Whether `viewport` is the one a new document starts with: nobody has looked at it yet. */
export function isUnviewed(viewport: Frozen<Viewport>): boolean {
  return viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1;
}

/** The opening view of `doc`, or null when it has no pages (the free canvas stays as it is). */
export function openingView(doc: Frozen<Document>, width: number, height: number): Viewport | null {
  const first = pageOrder(doc)[0];
  if (!first || !(width > 0) || !(height > 0)) return null;
  return openingViewport(sheetBox(doc, first), width, height);
}

/**
 * Opens the editor's first document on its first page as soon as the canvas has a size, once. A
 * document with a saved view, a view moved before then, or another document loaded, keeps its own.
 */
export class OpeningView {
  #pending: boolean;

  constructor(viewport: Frozen<Viewport>) {
    this.#pending = isUnviewed(viewport);
  }

  /** The canvas has `size` now: returns the view to open on, or null to keep the current one. */
  sized(doc: Frozen<Document>, size: { width: number; height: number } | null): Viewport | null {
    if (!this.#pending || !size || !(size.width > 0) || !(size.height > 0)) return null;
    this.#pending = false;
    return isUnviewed(doc.viewport) ? openingView(doc, size.width, size.height) : null;
  }

  /** Another document was loaded: it keeps its view. */
  cancel(): void {
    this.#pending = false;
  }
}
