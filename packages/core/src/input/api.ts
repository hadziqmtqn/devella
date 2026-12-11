// The editor's view commands: pan and zoom to show the whole document or some elements. They only
// move the viewport, which is saved with the document but is not an undo step.

import type { Document } from '../model';
import { type Box, unionBox, worldBox } from '../model/geometry';
import { nearestSheet, sheetBox, sheetOrigins } from '../pages';
import { elementsById, originOf } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import {
  centerViewport,
  clampZoom,
  fitViewport,
  revealViewport,
  type Viewport,
  worldToScreen,
} from './viewport';

/** View commands on the editor. */
export interface ViewCommands {
  /** Pan and zoom: `screen = world × zoom + (x, y)`. */
  getViewport(): Frozen<Viewport>;
  /** Pans and zooms (zoom is clamped to 10–400%). Saved with the document; not an undo step. */
  setViewport(viewport: Viewport): void;
  /**
   * Pans and zooms so every page and element (or only elements `ids`) is on screen, centred, at
   * 100% at most ("Show all"). Returns false when there is nothing to show.
   */
  zoomToFit(ids?: Iterable<string>): boolean;
  /**
   * Pans, keeping the zoom, so elements `ids` are centred on screen, unless they already are all on
   * screen. Returns false when there are no such elements.
   */
  scrollIntoView(ids: Iterable<string>): boolean;
  /**
   * Pans, keeping the zoom, so elements `ids` are centred on screen even when they are on screen
   * already. Returns false when there are no such elements.
   */
  centerOn(ids: Iterable<string>): boolean;
  /**
   * Pans and zooms so page `id` fills the screen, centred, at 100% at most. With `clear`, that many
   * CSS px at the left or right edge are kept clear (a panel over the canvas there): the page is
   * centred in the rest. Returns false when there is no such page.
   */
  zoomToSheet(id: string, options?: { clear?: { left?: number; right?: number } }): boolean;
  /**
   * Where elements `ids` are drawn now, in CSS px from the canvas's top-left corner: the box
   * around their turned outlines at the current pan and zoom. Null when there are no such
   * elements. UI that sits next to the selection (the quick-settings bubble) places itself by it.
   */
  getScreenBounds(ids: Iterable<string>): Box | null;
  /**
   * The page nearest the middle of the screen (0 away when the middle is on it), whatever is
   * selected: the one the page indicator counts. Null without pages or before the canvas is laid out.
   */
  getCurrentSheet(): string | null;
  /**
   * Zooms by `factor` (1.2 zooms in a step, 1 / 1.2 out) around the middle of the editor, clamped
   * to 10–400%. The zoom bar's − and + and Ctrl/Cmd + − / + do this.
   */
  zoomBy(factor: number): void;
  /** Zooms to `zoom` (1 is 100%) around the middle of the editor, clamped to 10–400%. */
  zoomTo(zoom: number): void;
}

export interface ViewHost {
  readonly store: DocumentStore;
  /** The canvas size in px, or null before it is laid out. */
  size(): { width: number; height: number } | null;
}

/** The view commands for an editor. */
export function createViewCommands(host: ViewHost): ViewCommands {
  const { store } = host;
  // The point in the middle of the editor stays put.
  const zoomAround = (target: number) => {
    const { x, y, zoom } = store.document.viewport;
    const next = clampZoom(target);
    const size = host.size();
    const mx = size ? size.width / 2 : 0;
    const my = size ? size.height / 2 : 0;
    const k = next / zoom;
    store.setViewport({ x: mx - (mx - x) * k, y: my - (my - y) * k, zoom: next });
  };
  return {
    getViewport: () => store.document.viewport,
    setViewport: ({ x, y, zoom }) => store.setViewport({ x, y, zoom: clampZoom(zoom) }),
    zoomToFit(ids) {
      const size = host.size();
      const box =
        ids === undefined ? documentBox(store.document) : elementsBox(store.document, ids);
      if (!size || !box) return false;
      store.setViewport(fitViewport(box, size.width, size.height));
      return true;
    },
    scrollIntoView(ids) {
      const size = host.size();
      const box = elementsBox(store.document, ids ?? []);
      if (!size || !box) return false;
      const doc = store.document;
      const next = revealViewport(doc.viewport, box, size.width, size.height);
      if (next !== doc.viewport) store.setViewport(next);
      return true;
    },
    centerOn(ids) {
      const size = host.size();
      const doc = store.document;
      const box = elementsBox(doc, ids ?? []);
      if (!size || !box) return false;
      store.setViewport(centerViewport(box, size.width, size.height, doc.viewport.zoom));
      return true;
    },
    zoomToSheet(id, options) {
      const size = host.size();
      const doc = store.document;
      const sheet = doc.sheets.find((s) => s.id === id);
      if (!size || !sheet) return false;
      const left = Math.max(0, options?.clear?.left ?? 0);
      const right = Math.max(0, options?.clear?.right ?? 0);
      const width = Math.max(1, size.width - left - right);
      const fit = fitViewport(sheetBox(doc, sheet), width, size.height);
      store.setViewport({ ...fit, x: fit.x + left });
      return true;
    },
    zoomBy(factor) {
      if (factor > 0) zoomAround(store.document.viewport.zoom * factor);
    },
    zoomTo(zoom) {
      if (zoom > 0) zoomAround(zoom);
    },
    getCurrentSheet() {
      const size = host.size();
      const doc = store.document;
      if (!size || !(size.width > 0)) return null;
      const { x, y, zoom } = doc.viewport;
      const middle = { x: (size.width / 2 - x) / zoom, y: (size.height / 2 - y) / zoom };
      return nearestSheet(doc, middle)?.id ?? null;
    },
    getScreenBounds(ids) {
      const doc = store.document;
      const box = elementsBox(doc, ids ?? []);
      if (!box) return null;
      const { zoom } = doc.viewport;
      const at = worldToScreen(doc.viewport, box);
      return { x: at.x, y: at.y, width: box.width * zoom, height: box.height * zoom };
    },
  };
}

// Every page and element, in world coordinates.
function documentBox(doc: Frozen<Document>): Box | null {
  const origins = sheetOrigins(doc);
  const sheets = doc.sheets.map((sheet) => {
    const at = origins.get(sheet.id) ?? sheet;
    return { x: at.x, y: at.y, width: sheet.width, height: sheet.height };
  });
  return unionBox([...sheets, ...doc.elements.map((el) => worldBox(el, originOf(doc, el)))]);
}

function elementsBox(doc: Frozen<Document>, ids: Iterable<string>): Box | null {
  const byId = elementsById(doc);
  const boxes: Box[] = [];
  for (const id of ids) {
    const el = byId.get(id);
    if (el) boxes.push(worldBox(el, originOf(doc, el)));
  }
  return unionBox(boxes);
}
