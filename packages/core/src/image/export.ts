// Pictures in an export: the export's SVG is drawn through `<img>`, where nothing outside the SVG
// loads (no object URL, no other file), so each picture goes in as a data URL. Runs without a DOM.

import type { Document, Element } from '../model';
import type { Frozen } from '../store';
import { type ImageSources, mapSources } from './sources';

/** Data URLs of pictures `assetIds`, for one page of an export to draw. */
export type PictureUrls = (assetIds: ReadonlySet<string>) => Promise<ImageSources>;

/** The pictures of an export, from its start: they stay to be had until `end`. */
export interface ExportPictures {
  /**
   * Finds the files of pictures `assetIds` of `document`. The export holds the files, and makes
   * data URLs of them page by page: as text they take far more memory.
   */
  find(document: Frozen<Document>, assetIds: ReadonlySet<string>): Promise<PictureUrls>;
  /** All files are found, or none are needed any more. */
  end(): void;
}

/** The asset ids the pictures among `elements` show. */
export function assetIdsOf(elements: Iterable<Frozen<Element>>): Set<string> {
  const ids = new Set<string>();
  for (const el of elements) if (el.type === 'image') ids.add(el.assetId);
  return ids;
}

/** The files `file` finds of pictures `assetIds`, by asset id. */
export async function filesOf(
  assetIds: Iterable<string>,
  file: (assetId: string) => Promise<Blob | null>,
): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  await Promise.all(
    [...assetIds].map(async (id) => {
      const blob = await file(id).catch(() => null);
      if (blob) files.set(id, blob);
    }),
  );
  return files;
}

/** `blob` as a `data:` URL. */
export async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/**
 * Sources for an export: a data URL for each of `assetIds` whose file `file` finds; the rest show
 * the missing-picture placeholder, in words that go by `elsewhere`.
 */
export async function exportSources(
  assetIds: Iterable<string>,
  file: (assetId: string) => Promise<Blob | null>,
  elsewhere?: ImageSources['elsewhere'],
): Promise<ImageSources> {
  const urls = new Map<string, string>();
  await Promise.all(
    [...assetIds].map(async (id) => {
      const blob = await file(id).catch(() => null);
      if (blob) urls.set(id, await dataUrl(blob));
    }),
  );
  return mapSources(urls, elsewhere);
}
