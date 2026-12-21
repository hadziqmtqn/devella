// Files for a new icon pack (#260), as the browser gives them: dropped (files, folders read through
// their entries, ZIPs) or picked (files, or a whole folder with `webkitdirectory`). Also guesses a
// name for the pack: the folder's or the ZIP's. Browser only; the files go to `makeIconPack`.

import { MAX_PACK_ICONS } from '../../library/convert';

/** Files read at most from one drop or pick, so a huge folder is not walked to the end. */
export const MAX_GATHERED: number = MAX_PACK_ICONS * 2;

export interface Gathered {
  files: File[];
  /** A name for the pack: the folder's or the ZIP's, or empty. */
  name: string;
  /** More files were there than `MAX_GATHERED`. */
  truncated: boolean;
}

// The bits of the File and Directory Entries API used here.
interface Entry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?(ok: (file: File) => void, fail: (error: unknown) => void): void;
  createReader?(): {
    readEntries(ok: (entries: Entry[]) => void, fail: (e: unknown) => void): void;
  };
}

const stem = (name: string) => name.replace(/\.zip$/i, '');

async function walk(entry: Entry, into: File[]): Promise<boolean> {
  if (into.length >= MAX_GATHERED) return true;
  if (entry.isFile && entry.file) {
    if (entry.name.startsWith('.')) return false;
    into.push(await new Promise<File>((ok, fail) => entry.file?.(ok, fail)));
    return false;
  }
  if (!entry.isDirectory || !entry.createReader) return false;
  const reader = entry.createReader();
  // A reader gives a folder's entries a batch at a time, until an empty batch.
  for (;;) {
    const batch = await new Promise<Entry[]>((ok, fail) => reader.readEntries(ok, fail));
    if (batch.length === 0) return false;
    for (const child of batch) {
      if (child.name.startsWith('.')) continue;
      if (await walk(child, into)) return true;
    }
  }
}

/** The files of a drop, folders opened. */
export async function gatherDrop(data: DataTransfer): Promise<Gathered> {
  // Read now: a drop's items can only be read while its event is handled. Files are taken as
  // they are; folders are walked through their entries.
  const entries: Entry[] = [];
  const files: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue;
    const entry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }
    ).webkitGetAsEntry?.();
    if (entry?.isDirectory) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file && !file.name.startsWith('.')) files.push(file);
    }
  }
  if (entries.length === 0 && files.length === 0) return gatherPicked(Array.from(data.files ?? []));
  let truncated = files.length > MAX_GATHERED;
  files.splice(MAX_GATHERED);
  for (const entry of entries) {
    try {
      truncated = (await walk(entry, files)) || truncated;
    } catch {
      // An entry that cannot be read is left out.
    }
    if (truncated) break;
  }
  const single = data.items?.length === 1;
  const folder = single ? entries[0] : undefined;
  const zip =
    single && files.length === 1 && /\.zip$/i.test(files[0]?.name ?? '') ? files[0] : undefined;
  const name = stem(folder?.name ?? zip?.name ?? '');
  return { files, name, truncated };
}

/** Files from a file picker; with `webkitdirectory` they carry their folder in their path. */
export function gatherPicked(picked: readonly File[]): Gathered {
  const files = picked.filter((file) => !file.name.startsWith('.')).slice(0, MAX_GATHERED);
  const first = picked[0];
  const folder = (first as (File & { webkitRelativePath?: string }) | undefined)?.webkitRelativePath
    ?.split('/')
    .slice(0, -1)[0];
  const name =
    folder || (picked.length === 1 && first && /\.zip$/i.test(first.name) ? stem(first.name) : '');
  return { files, name, truncated: picked.length > MAX_GATHERED };
}

const MARK = 'data-devella-pack-picker';

/**
 * Asks for files (or a whole folder) with a hidden file input, in the page as the picture picker
 * does. A cancelled picker never resolves.
 */
export function pickFiles(doc: Document, folder: boolean): Promise<Gathered> {
  for (const old of Array.from(doc.querySelectorAll(`input[${MARK}]`))) old.remove();
  const input = doc.createElement('input');
  input.type = 'file';
  input.multiple = true;
  if (folder) input.setAttribute('webkitdirectory', '');
  else input.accept = '.svg,image/svg+xml,.zip,application/zip';
  input.hidden = true;
  input.setAttribute(MARK, '');
  doc.body.append(input);
  return new Promise((resolve) => {
    // Only `change` counts: Firefox can send `cancel` before the files it then picks.
    input.addEventListener(
      'change',
      () => {
        input.remove();
        resolve(gatherPicked(Array.from(input.files ?? [])));
      },
      { once: true },
    );
    input.click();
  });
}
