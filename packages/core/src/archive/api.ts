// `.devella` export and import on the editor: the document with its picture files in one file
// (format.ts), to move it to another device or browser. Import replaces the document, as `load`
// does: the files go into this editor's asset store first (image/adoption.ts). The canvas then
// asks the store for them as it draws the pictures, as for any document.
//
// Keeping the files can take a while (a store behind a slow server). The built-in UI shows that
// meanwhile and lets nobody edit (ui/archive/opening.ts), but the host may show another note, or
// have a UI of its own. An import that would replace something else than what was there when it
// began is dropped: what is on the canvas by then is never thrown away.

import type { Adoption } from '../image/adoption';
import { assetIdsOf } from '../image/export';
import type { ArchiveFiles } from '../image/mount';
import { takeTurns } from '../image/turns';
import type { Activity } from '../input/activity';
import { type Document, loadDocument } from '../model';
import type { DocumentStore } from '../store';
import { watchEdits } from './edits';
import { readArchive, writeArchive } from './format';

/** The `.devella` file's type: a ZIP. */
export const ARCHIVE_MIME = 'application/zip';
export const ARCHIVE_EXTENSION = '.devella';

/**
 * Why an import left the document as it was. `unreadable`: the file is not a `.devella` this version
 * reads. `changed`: while its pictures were being kept, the document was edited, another one was
 * loaded, or the editor was destroyed; the same import again would go through. `cancelled`: by
 * `cancelImport`, the user, or another file that was opened after it.
 */
export type ArchiveImportProblem = 'cancelled' | 'changed' | 'unreadable';

export interface ArchiveExportOptions {
  /**
   * Called when pictures the document shows are left out, with how many: the asset store does not
   * have their files, or could not give them.
   */
  missing?(count: number): void;
}

/** What an import did. */
export interface ArchiveImportResult {
  /** Whether the document was loaded. */
  ok: boolean;
  /** Why it was not, when `ok` is false. */
  problem?: ArchiveImportProblem;
  /**
   * Pictures that show as missing: their file was not in it, was refused (an SVG with no sanitizer,
   * or one it would not pass), or could not be kept (`notStored`).
   */
  missing: number;
  /** Those of `missing` whose file is in it, but the asset store could not keep. */
  notStored: number;
}

export interface ArchiveCommands {
  /**
   * The document as a `.devella` file: `doc.json` and the pictures' files under `assets/`, in one
   * ZIP. Pictures whose file is not to be had are left out and stay missing (`options.missing`).
   */
  exportArchive(options?: ArchiveExportOptions): Promise<Blob>;
  /**
   * Opens a `.devella` file in place of the document (it is checked and migrated, as `load`; undo
   * history starts again). Its pictures' files are kept in the asset store; SVG files are cleaned
   * by the `svgSanitizer` again, and refused without one. Resolves with `ok` false, and the
   * document unchanged, when the file is not one, and when the document was edited or replaced
   * before all files were kept. A file still being opened is given up for this one. Pictures whose
   * upload began before are not waited for: they are dropped once the file opens, as by `load`.
   */
  importArchive(file: Blob): Promise<ArchiveImportResult>;
  /**
   * Gives up opening a `.devella` file: `importArchive` resolves at once, and the document stays.
   * Returns false when there is none to give up, also once it is replacing the document.
   */
  cancelImport(): boolean;
}

export interface ArchiveHost {
  readonly store: DocumentStore;
  readonly files: ArchiveFiles;
  readonly activity: Pick<Activity, 'pressed' | 'released' | 'set'>;
  /** Ends typing, keeping the text, so it is in the file. */
  commit(): void;
  /** Replaces the document (the editor's `load`). */
  load(doc: Document): void;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

const refused = (problem: ArchiveImportProblem): ArchiveImportResult => {
  return { ok: false, problem, missing: 0, notStored: 0 };
};

/** An import under way. */
interface Run {
  readonly name: string;
  cancelled: boolean;
  cancel(): void;
}

export function createArchiveCommands(host: ArchiveHost): ArchiveCommands {
  const { store, activity } = host;
  let current: Run | null = null;
  const tell = () => {
    try {
      activity.set({ opening: current?.name ?? null });
    } catch (error) {
      // A listener's, of the host: the import goes on.
      queueMicrotask(() => {
        throw error;
      });
    }
  };

  const open = async (file: Blob, run: Run): Promise<ArchiveImportResult> => {
    const edits = watchEdits(store);
    // Set once a picture was left out: the import cannot go on, even if the edit is undone.
    let dropped = false;
    const wanted = () => {
      dropped ||= run.cancelled || edits.edited();
      return !dropped;
    };
    let adoption: Adoption | undefined;
    let opened = false;
    try {
      let doc: Document;
      let files: Map<string, Uint8Array>;
      try {
        const archive = await readArchive(await bytesOf(file));
        doc = loadDocument(archive.document);
        files = archive.files;
      } catch {
        return refused('unreadable');
      }
      let missing = 0;
      let notStored = 0;
      // A document also lists pictures that were deleted; nobody misses those.
      const shown = assetIdsOf(doc.elements);
      adoption = host.files.adoption(doc.id);
      const { adopt, ready } = adoption;
      await ready;
      const turn = takeTurns();
      const adopting = Object.values(doc.assets).map((asset) =>
        turn(async () => {
          // Nobody will see the rest.
          if (!wanted()) return;
          const data = files.get(asset.id);
          let kept: Awaited<ReturnType<Adoption['adopt']>> = null;
          if (data) {
            const blob = new Blob([data as BlobPart], { type: asset.mime });
            try {
              kept = await adopt(asset, blob, wanted);
            } catch {
              if (shown.has(asset.id)) notStored += 1;
            }
          }
          if (kept) Object.assign(asset, kept);
          else if (shown.has(asset.id)) missing += 1;
        }),
      );
      await Promise.all(adopting);
      // Not everything the user does is in the document at once, and a load would drop the rest:
      // a picture lands when it is stored, a stroke when the pen is lifted. An upload from before the
      // import is for the document that goes, and nobody waits for it; a stroke is, whenever it began.
      while (!run.cancelled && !edits.edited() && (edits.pending() || activity.pressed)) {
        await (edits.pending() ? store.idle() : activity.released());
      }
      if (!wanted()) return refused(run.cancelled ? 'cancelled' : 'changed');
      // From here on there is no way back, whatever the host's listeners do or throw.
      current = null;
      opened = true;
      host.load(doc);
      return { ok: true, missing, notStored };
    } finally {
      edits.stop();
      adoption?.end(opened);
    }
  };

  return {
    async exportArchive(options = {}) {
      host.commit();
      const doc = store.document;
      const files = new Map<string, Uint8Array>();
      // Asked for together, before another document can be loaded; the store gets them in turns.
      const ids = Object.keys(doc.assets);
      const found = await Promise.all(ids.map((id) => host.files.file(id).catch(() => null)));
      for (const [i, id] of ids.entries()) {
        const file = found[i];
        if (file) files.set(id, await bytesOf(file));
      }
      const missing = [...assetIdsOf(doc.elements)].filter((id) => !files.has(id)).length;
      if (missing > 0) options.missing?.(missing);
      return new Blob([writeArchive(doc, files) as BlobPart], { type: ARCHIVE_MIME });
    },
    async importArchive(file) {
      const run: Run = { name: (file as File).name ?? '', cancelled: false, cancel: () => {} };
      const cancelled = new Promise<ArchiveImportResult>((resolve) => {
        run.cancel = () => {
          run.cancelled = true;
          resolve(refused('cancelled'));
        };
      });
      // Of two files, the one chosen last is the one to see, whichever is ready first.
      current?.cancel();
      current = run;
      // The UI covers the editor now, which ends what the user was typing around the canvas.
      tell();
      try {
        // Uploads under way end by themselves; nobody has to wait for them.
        return await Promise.race([open(file, run), cancelled]);
      } finally {
        if (current === run) current = null;
        tell();
      }
    },
    cancelImport() {
      current?.cancel();
      return current !== null;
    },
  };
}
