// Image blocks in the document: Draft functions, so each runs inside one store change (one undo
// step) and without a DOM. Adding pictures, replacing one's file, its caption, its tint, and
// "Original shape" (its own proportions back after a Shift stretch), and a size by the longest side
// (an icon's quick sizes).

import type { Asset, ImageElement, TextStyle } from '../model';
import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt, unlockedIds } from '../selection/commands';
import type { Draft } from '../store';
import { CASCADE_STEP, DEFAULT_CAPTION_STYLE, initialImageSize, PAGE_MARGIN } from './layout';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Adds a picture for each of `assets` (and their metadata), centred on world point `at`, the next
 * ones stepping down and right. Each goes on the page under its centre, fitted to the page and
 * kept inside its margins, or on the canvas. Returns their ids.
 */
export function addImages(draft: Draft, assets: readonly Asset[], at: Point): string[] {
  const ids: string[] = [];
  assets.forEach((asset, i) => {
    draft.setAsset(asset);
    const doc = draft.document;
    const centre = { x: at.x + i * CASCADE_STEP, y: at.y + i * CASCADE_STEP };
    const sheet = sheetAt(doc, centre);
    const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
    const { width, height } = initialImageSize(asset, sheet);
    let x = centre.x - width / 2 - o.x;
    let y = centre.y - height / 2 - o.y;
    if (sheet) {
      x = clamp(x, PAGE_MARGIN, sheet.width - PAGE_MARGIN - width);
      y = clamp(y, PAGE_MARGIN, sheet.height - PAGE_MARGIN - height);
    }
    const parentId = sheet?.id ?? null;
    const el: ImageElement = {
      id: newId('el'),
      type: 'image',
      parentId,
      x,
      y,
      rotation: 0,
      z: maxZ(doc.elements, parentId) + 1,
      locked: false,
      assetId: asset.id,
      width,
      height,
    };
    draft.addElement(el);
    ids.push(el.id);
  });
  return ids;
}

/** Whether `el` is a picture whose file can be replaced: one that is not locked. */
export const isReplaceable = <T extends { type: string; locked: boolean }>(
  el: T | undefined,
): el is Extract<T, { type: 'image' }> => el?.type === 'image' && !el.locked;

/**
 * Shows `asset` in picture `id` instead of its file: it keeps its place, width, caption, tint and
 * turn, and its height follows the new picture's proportions. Metadata no block uses any more
 * leaves the document. False when `id` is not an unlocked picture.
 */
export function replaceImageAsset(draft: Draft, id: string, asset: Asset): boolean {
  const el = draft.element(id);
  if (!isReplaceable(el)) return false;
  const before = el.assetId;
  draft.setAsset(asset);
  draft.updateElement(id, (edit) => {
    if (edit.type !== 'image') return;
    edit.assetId = asset.id;
    edit.height = edit.width * (asset.height / Math.max(1, asset.width));
  });
  if (before !== asset.id && !draft.document.elements.some(usesAsset(before))) {
    draft.removeAsset(before);
  }
  return true;
}

const usesAsset = (assetId: string) => (el: { type: string; assetId?: string }) =>
  el.type === 'image' && el.assetId === assetId;

// The unlocked pictures among `ids`.
function pictures(draft: Draft, ids: Iterable<string>): string[] {
  return unlockedIds(draft, ids).filter((id) => draft.element(id)?.type === 'image');
}

/**
 * Gives the pictures among `ids` a caption with `text` (one in the default style where they had
 * none), or with null takes their captions away. Returns the ids changed.
 */
export function setImageCaption(
  draft: Draft,
  ids: Iterable<string>,
  text: string | null,
): string[] {
  const changed = pictures(draft, ids);
  for (const id of changed) {
    draft.updateElement(id, (edit) => {
      if (edit.type !== 'image') return;
      if (text === null) delete edit.caption;
      else edit.caption = { text, style: edit.caption?.style ?? newCaptionStyle() };
    });
  }
  return changed;
}

/** A copy of the style new captions have. */
export function newCaptionStyle(): TextStyle {
  return { ...DEFAULT_CAPTION_STYLE };
}

/**
 * Tints the pictures among `ids` whose file is a one-colour SVG with `color`, or with null shows
 * their own colours again. Returns the ids changed.
 */
export function setImageTint(draft: Draft, ids: Iterable<string>, color: string | null): string[] {
  const doc = draft.document;
  const changed = pictures(draft, ids).filter((id) => {
    const el = draft.element(id);
    return el?.type === 'image' && canTint(doc.assets[el.assetId]);
  });
  for (const id of changed) {
    draft.updateElement(id, (edit) => {
      if (edit.type !== 'image') return;
      if (color === null) delete edit.tint;
      else edit.tint = color;
    });
  }
  return changed;
}

/**
 * Gives the pictures among `ids` that can be tinted the automatic tint (`auto`: the ink of the
 * surface under them, dark on paper and light on a dark canvas).
 */
export function autoTint(draft: Draft, ids: Iterable<string>): void {
  setImageTint(draft, ids, 'auto');
}

/** Whether a picture of `asset` can be tinted: a one-colour SVG. */
export function canTint(asset: Pick<Asset, 'kind' | 'monochrome'> | undefined): boolean {
  return asset?.kind === 'svg' && asset.monochrome === true;
}

/**
 * "Original shape": the pictures among `ids` take their file's proportions again, keeping their
 * width and place. Pictures whose file the document has no metadata for stay. Returns the ids
 * changed.
 */
export function restoreImageShape(draft: Draft, ids: Iterable<string>): string[] {
  const doc = draft.document;
  const changed: string[] = [];
  for (const id of pictures(draft, ids)) {
    const el = draft.element(id);
    const asset = el?.type === 'image' ? doc.assets[el.assetId] : undefined;
    if (!asset || asset.width <= 0 || asset.height <= 0) continue;
    draft.updateElement(id, (edit) => {
      if (edit.type === 'image') edit.height = edit.width * (asset.height / asset.width);
    });
    changed.push(id);
  }
  return changed;
}

/**
 * Sizes the pictures among `ids` to `size` px on their longest side, keeping their proportions and
 * their centre (so a turned picture stays put, and attached lines follow). Pictures already that
 * size stay. Returns the ids changed.
 */
export function setImageSize(draft: Draft, ids: Iterable<string>, size: number): string[] {
  if (!Number.isFinite(size) || size <= 0) return [];
  const changed: string[] = [];
  for (const id of pictures(draft, ids)) {
    const el = draft.element(id);
    if (el?.type !== 'image') continue;
    const k = size / Math.max(el.width, el.height, 1e-6);
    if (Math.abs(k - 1) < 1e-9) continue;
    draft.updateElement(id, (edit) => {
      if (edit.type !== 'image') return;
      const width = edit.width * k;
      const height = edit.height * k;
      edit.x += (edit.width - width) / 2;
      edit.y += (edit.height - height) / 2;
      edit.width = width;
      edit.height = height;
    });
    changed.push(id);
  }
  return changed;
}

/** The longest side of picture `el`, rounded to a px. */
export function imageSize(el: Pick<ImageElement, 'width' | 'height'>): number {
  return Math.round(Math.max(el.width, el.height));
}
