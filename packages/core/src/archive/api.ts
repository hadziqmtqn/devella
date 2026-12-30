// `.devella` export and import on the editor: the document with its picture files in one file
// (format.ts), to move it to another device or browser. Import replaces the document, as `load`
// does: the files go into this editor's asset store first, recorded as the document's, and the
// pictures show from them at once.

import type { ArchiveFiles } from '../image/mount';
import { type Document, loadDocument } from '../model';
import type { Frozen } from '../store';
import { readArchive, writeArchive } from './format';

/** The `.devella` file's type: a ZIP. */
export const ARCHIVE_MIME = 'application/zip';
export const ARCHIVE_EXTENSION = '.devella';

/** What an import did. */
export interface ArchiveImportResult {
  /** Whether the document was loaded. False: the file is not a `.devella` this version reads. */
  ok: boolean;
  /**
   * Pictures whose file was not in it, or was refused (an SVG with no sanitizer, or one it would
   * not pass): they show as missing.
   */
  missing: number;
}

export interface ArchiveCommands {
  /**
   * The document as a `.devella` file: `doc.json` and the pictures' files under `assets/`, in one
   * ZIP. Pictures whose file this browser does not have are left out and stay missing.
   */
  exportArchive(): Promise<Blob>;
  /**
   * Opens a `.devella` file in place of the document (it is checked and migrated, as `load`; undo
   * history starts again). Its pictures' files are kept in the asset store; SVG files are cleaned
   * by the `svgSanitizer` again, and refused without one. Resolves with `ok`
   * false, and the document unchanged, when the file is not one.
   */
  importArchive(file: Blob): Promise<ArchiveImportResult>;
}

export interface ArchiveHost {
  document(): Frozen<Document>;
  readonly files: ArchiveFiles;
  /** Ends typing, keeping the text, so it is in the file. */
  commit(): void;
  /** Replaces the document (the editor's `load`). */
  load(doc: Document): void;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

export function createArchiveCommands(host: ArchiveHost): ArchiveCommands {
  return {
    async exportArchive() {
      host.commit();
      const doc = host.document();
      const files = new Map<string, Uint8Array>();
      // All at once: a store behind a server takes a round trip for each.
      const ids = Object.keys(doc.assets);
      const found = await Promise.all(ids.map((id) => host.files.file(id).catch(() => null)));
      for (const [i, id] of ids.entries()) {
        const file = found[i];
        if (file) files.set(id, await bytesOf(file));
      }
      return new Blob([writeArchive(doc, files) as BlobPart], { type: ARCHIVE_MIME });
    },
    async importArchive(file) {
      let doc: Document;
      let files: Map<string, Uint8Array>;
      try {
        const archive = await readArchive(await bytesOf(file));
        doc = loadDocument(archive.document);
        files = archive.files;
      } catch {
        return { ok: false, missing: 0 };
      }
      let missing = 0;
      const lease = host.files.lease();
      try {
        await lease.ready;
        const adopting = Object.values(doc.assets).map(async (asset) => {
          const data = files.get(asset.id);
          const blob = data && new Blob([data as BlobPart], { type: asset.mime });
          const kept = blob && (await host.files.adopt(asset, blob, doc.id).catch(() => null));
          if (kept) Object.assign(asset, kept);
          else missing += 1;
        });
        await Promise.all(adopting);
        host.load(doc);
      } finally {
        lease.end();
      }
      return { ok: true, missing };
    },
  };
}
