// What cut and copy put on the clipboard: the elements, in world coordinates, with the assets
// their images use, as JSON text. Works without a DOM; the editor keeps the last copy in memory
// and a host can put the text on the system clipboard too, so blocks paste into another editor.

import {
  type Asset,
  createEmptyDocument,
  type Document,
  type Element,
  loadDocument,
} from '../model';
import { isObject } from '../model/check';
import { isLine } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { withGroups } from '../selection/commands';
import type { Frozen } from '../store';

/** Marks clipboard text as Devella elements. */
export const CLIPBOARD_KIND = 'devella/elements';

export interface ClipboardPayload {
  kind: typeof CLIPBOARD_KIND;
  schemaVersion: number;
  /** In document order, on the canvas (`parentId` null) at their world coordinates. */
  elements: Element[];
  /** Assets the images among `elements` use, keyed by id. */
  assets: Record<string, Asset>;
}

/**
 * The payload for elements `ids`, with the rest of their groups and the lines that join two of
 * them. A line copied without the blocks at both ends lets go of the missing ones and keeps where
 * it is drawn. Null when none of `ids` exist.
 */
export function copyPayload(doc: Frozen<Document>, ids: Iterable<string>): ClipboardPayload | null {
  const byId = new Map(doc.elements.map((el) => [el.id, el]));
  const chosen = new Set(
    withGroups(
      doc.elements,
      [...ids].filter((id) => byId.has(id)),
    ),
  );
  if (chosen.size === 0) return null;
  for (const el of doc.elements) {
    if (el.type !== 'shape' || !el.startBinding || !el.endBinding) continue;
    if (chosen.has(el.startBinding.elementId) && chosen.has(el.endBinding.elementId)) {
      chosen.add(el.id);
    }
  }
  const origins = sheetOrigins(doc);
  const assets: Record<string, Asset> = {};
  const elements = doc.elements
    .filter((el) => chosen.has(el.id))
    .map((el) => {
      const copy = structuredClone(el) as Element;
      const o = el.parentId === null ? undefined : origins.get(el.parentId);
      copy.x += o?.x ?? 0;
      copy.y += o?.y ?? 0;
      copy.parentId = null;
      if (copy.type === 'shape') {
        if (copy.startBinding && !chosen.has(copy.startBinding.elementId)) delete copy.startBinding;
        if (copy.endBinding && !chosen.has(copy.endBinding.elementId)) delete copy.endBinding;
        if (isLine(copy)) {
          if (!copy.startBinding) delete copy.startEdge;
          if (!copy.endBinding) delete copy.endEdge;
          if (!copy.startBinding && !copy.endBinding) delete copy.axis;
        }
      }
      if (copy.type === 'image') {
        const asset = doc.assets[copy.assetId];
        if (asset) assets[asset.id] = structuredClone(asset) as Asset;
      }
      return copy;
    });
  return { kind: CLIPBOARD_KIND, schemaVersion: doc.schemaVersion, elements, assets };
}

/** The payload as clipboard text. */
export function writePayload(payload: ClipboardPayload): string {
  return JSON.stringify(payload);
}

/**
 * Reads clipboard text. Null unless it is Devella elements this version can read; the elements
 * are checked (and migrated) like a document, so a bad paste can't break the document.
 */
export function readPayload(text: string | null | undefined): ClipboardPayload | null {
  if (typeof text !== 'string' || !text.includes(CLIPBOARD_KIND)) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || value.kind !== CLIPBOARD_KIND || !Array.isArray(value.elements)) {
    return null;
  }
  try {
    const doc = loadDocument({
      ...createEmptyDocument(''),
      schemaVersion: value.schemaVersion,
      elements: value.elements,
      assets: isObject(value.assets) ? value.assets : {},
    });
    if (doc.elements.length === 0 || doc.elements.some((el) => el.parentId !== null)) return null;
    return {
      kind: CLIPBOARD_KIND,
      schemaVersion: doc.schemaVersion,
      elements: doc.elements,
      assets: doc.assets,
    };
  } catch {
    return null;
  }
}
