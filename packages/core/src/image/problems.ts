// What an import left out, told to whoever listens (`editor.on('imageproblem')`): the picker, a
// drop, a paste, Replace and the Library have nobody waiting for their result, so their problems
// are reported here (#319). The built-in UI shows them as a message (ui/image-problems/). Runs
// without a DOM.

import type { ImageImportProblem } from './import';
import { acceptedImages, imageFormat } from './processor';

/** A file an import left out, and why. */
export interface ImageProblem {
  /** The file's name; empty when it has none. */
  name: string;
  /** `limit`: past the 12 files one import takes. `format`: not PNG, JPEG, WebP, GIF or SVG. */
  problem: ImageImportProblem | 'limit';
}

export interface ImageProblemEvent {
  /** The files that did not go in, one or more. Others of the same import may have. */
  files: ImageProblem[];
}

export const nameOf = (file: Blob | undefined): string => (file as File | undefined)?.name ?? '';

/** The files among `files` an import does not even try: not a picture it takes, or too many. */
export function leftOut(files: readonly Blob[]): ImageProblem[] {
  const taken = new Set(acceptedImages(files));
  return files
    .filter((file) => !taken.has(file))
    .map((file) => ({ name: nameOf(file), problem: imageFormat(file) ? 'limit' : 'format' }));
}

/** The listeners of `imageproblem`. */
export class ImageProblems {
  readonly #listeners = new Set<(event: ImageProblemEvent) => void>();

  on(listener: (event: ImageProblemEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Tells the listeners about `files`; nothing when there are none. One that throws stops neither
   * the import nor the other listeners (as the store's `change`).
   */
  report(files: ImageProblem[]): void {
    if (files.length === 0) return;
    for (const listener of [...this.#listeners]) {
      try {
        listener({ files });
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  clear(): void {
    this.#listeners.clear();
  }
}
