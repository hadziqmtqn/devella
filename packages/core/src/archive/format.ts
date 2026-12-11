// The `.devella` file (CLAUDE.md, product decisions): a ZIP with the document as `doc.json` and
// each picture's file under `assets/`, named by its asset id, so a document moves between devices
// with its pictures. Entries are stored, not deflated (pictures are WebP or SVG already). Pure: no
// DOM, so it runs in Node and in a worker.

import { writeZip, type ZipEntry } from '../export/zip';
import type { Asset, Document } from '../model';
import type { Frozen } from '../store';
import { readZip, ZipError } from './unzip';

export const DOC_ENTRY = 'doc.json';
export const ASSET_FOLDER = 'assets/';

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
};

/** The entry name of asset `asset`'s file: `assets/<id>.<ext>`. */
export function assetEntryName(asset: Pick<Asset, 'id' | 'mime'>): string {
  return `${ASSET_FOLDER}${asset.id}.${EXTENSIONS[asset.mime] ?? 'bin'}`;
}

/**
 * The `.devella` file for `doc`, with `files` (asset id → bytes) under `assets/`. Assets without
 * a file are left out of `assets/` but keep their metadata: their pictures show as missing.
 */
export function writeArchive(
  doc: Frozen<Document>,
  files: ReadonlyMap<string, Uint8Array>,
  date: Date = new Date(),
): Uint8Array {
  const entries: ZipEntry[] = [
    { name: DOC_ENTRY, data: new TextEncoder().encode(JSON.stringify(doc)), date },
  ];
  for (const asset of Object.values(doc.assets)) {
    const data = files.get(asset.id);
    if (data) entries.push({ name: assetEntryName(asset), data, date });
  }
  return writeZip(entries);
}

export interface Archive {
  /** `doc.json`, parsed but not yet checked: `loadDocument` checks and migrates it. */
  document: unknown;
  /** Asset id → file, for the files under `assets/`. */
  files: Map<string, Uint8Array>;
}

/** Reads a `.devella` file. Throws a `ZipError` when it is not one. */
export async function readArchive(bytes: Uint8Array): Promise<Archive> {
  const entries = await readZip(bytes);
  const doc = entries.find((e) => e.name === DOC_ENTRY);
  if (!doc) throw new ZipError('No doc.json');
  let document: unknown;
  try {
    document = JSON.parse(new TextDecoder().decode(doc.data));
  } catch {
    throw new ZipError('doc.json is not JSON');
  }
  const files = new Map<string, Uint8Array>();
  for (const entry of entries) {
    if (!entry.name.startsWith(ASSET_FOLDER)) continue;
    const base = entry.name.slice(ASSET_FOLDER.length);
    const dot = base.lastIndexOf('.');
    const id = dot > 0 ? base.slice(0, dot) : base;
    if (id && !id.includes('/')) files.set(id, entry.data);
  }
  return { document, files };
}
