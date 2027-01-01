// Keeps attached lines on their blocks: after every change, lines whose blocks moved, resized,
// turned or changed rows get their stored ends worked out again (attach.ts). The store runs it
// on the draft before the change is finished, so it is part of the same undo step, and a line's
// stored geometry is where it is drawn: hit tests, handles and export all read it.

import type { Document, Element, ShapeElement } from '../model';
import { isLine } from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { Draft, Frozen } from '../store';
import { isPlaced, type LinePlacement, type LineScene, placeLine } from './attach';

/** What resolving reads in a draft: its elements and where its sheets are drawn now. */
export function draftScene(draft: Draft): LineScene {
  return {
    element: (id) => draft.element(id),
    origin: (parentId) =>
      parentId === null ? undefined : sheetOrigins(draft.document).get(parentId),
  };
}

/** What resolving reads in a finished document. */
export function documentScene(doc: Frozen<Document>): LineScene {
  const byId = elementsOf(doc);
  return {
    element: (id) => byId.get(id),
    origin: (parentId) => (parentId === null ? undefined : sheetOrigins(doc).get(parentId)),
  };
}

const byIdCache = new WeakMap<object, Map<string, Frozen<Element>>>();

function elementsOf(doc: Frozen<Document>): ReadonlyMap<string, Frozen<Element>> {
  let map = byIdCache.get(doc.elements);
  if (!map) {
    map = new Map(doc.elements.map((el) => [el.id, el]));
    byIdCache.set(doc.elements, map);
  }
  return map;
}

const attached = (el: Frozen<ShapeElement>): boolean =>
  el.startBinding !== undefined || el.endBinding !== undefined;

/** Whether `el` has anything its blocks gave it besides its ends. */
const marked = (el: Frozen<ShapeElement>): boolean =>
  el.axis !== undefined || el.startEdge !== undefined || el.endEdge !== undefined;

/** Writes `place` into line `id`, dropping `axis` and the edges when the placement has none. */
function write(draft: Draft, id: string, place: LinePlacement | null): void {
  draft.updateElement(id, (edit) => {
    if (edit.type !== 'shape') return;
    if (place) {
      edit.x = place.x;
      edit.y = place.y;
      edit.width = place.width;
      edit.height = place.height;
    }
    if (place?.axis) edit.axis = place.axis;
    else delete edit.axis;
    if (place?.startEdge !== undefined) edit.startEdge = place.startEdge;
    else delete edit.startEdge;
    if (place?.endEdge !== undefined) edit.endEdge = place.endEdge;
    else delete edit.endEdge;
  });
}

/**
 * Puts attached lines back on their blocks after a change from `before` (null: check every
 * line, as after a load). Only lines that changed, or whose blocks did, are worked out again,
 * unless sheets or the layout moved, which can move any block. A line attached to nothing loses
 * the `axis` and edges its blocks gave it.
 */
export function syncLines(draft: Draft, before: Frozen<Document> | null): void {
  const doc = draft.document;
  const all = !before || before.layout !== doc.layout || !sameList(before.sheets, doc.sheets);
  const old = before && elementsOf(before);
  let scene: LineScene | null = null;
  for (const el of doc.elements) {
    if (!isLine(el)) continue;
    if (!attached(el)) {
      if (marked(el)) write(draft, el.id, null);
      continue;
    }
    if (!all && old) {
      const same = (id: string | undefined) =>
        id === undefined || old.get(id) === draft.element(id);
      if (
        old.get(el.id) === el &&
        same(el.startBinding?.elementId) &&
        same(el.endBinding?.elementId)
      ) {
        continue;
      }
    }
    scene ??= draftScene(draft);
    const place = placeLine(el, scene);
    if (!place) {
      if (marked(el)) write(draft, el.id, null);
    } else if (!isPlaced(el, place)) {
      write(draft, el.id, place);
    }
  }
}

// A draft lists its sheets afresh after every change; they moved only if a sheet changed.
function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/**
 * Writes where line `id`'s blocks put it into its stored ends, before it lets go of them (a line
 * dragged on its own): it then stays exactly where it was drawn.
 */
export function bakeLine(draft: Draft, id: string): void {
  const el = draft.element(id);
  if (!el || !isLine(el) || !attached(el)) return;
  const place = placeLine(el, draftScene(draft));
  if (place && !isPlaced(el, place)) write(draft, id, place);
}
