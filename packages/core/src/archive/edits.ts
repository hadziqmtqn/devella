// Whether the document was edited since an import began (archive/api.ts).

import type { Document } from '../model';
import type { DocumentStore, Frozen } from '../store';

export interface EditWatch {
  /** Whether the document is another one than when the watch began, or the editor is gone. */
  edited(): boolean;
  /** Whether something started since the watch began has yet to land. */
  pending(): boolean;
  stop(): void;
}

// Whether `now` is `before`, except for the viewport: panning is no edit. A change shares what it
// leaves alone, undo brings the same parts back, and a load makes all of them anew.
const unchanged = (before: Frozen<Document>, now: Frozen<Document>): boolean =>
  (Object.keys({ ...before, ...now }) as (keyof Document)[]).every(
    (key) => key === 'viewport' || before[key] === now[key],
  );

/**
 * Watches the document of `store` from now on. What was already on its way does not count when it
 * lands: a picture whose upload began before the user chose to replace the document.
 */
export function watchEdits(store: DocumentStore): EditWatch {
  let before = store.document;
  let last = before;
  // Whether something started before the watch has yet to land. Results land in the order they were
  // started, so what is started now lands after all of them.
  let earlier = store.pending;
  if (earlier) {
    const passed = () => {
      earlier = false;
    };
    store.task(async () => {}, passed).catch(() => {});
  }
  const { started } = store;
  const stop = store.on('change', ({ document, late }) => {
    if (late && earlier && unchanged(before, last)) before = document;
    last = document;
  });
  return {
    edited: () => store.destroyed || !unchanged(before, store.document),
    pending: () => store.pending && store.started > started,
    stop,
  };
}
