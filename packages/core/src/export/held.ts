// The document an export is of. An export waits, for pictures still being imported, for fonts and for
// picture files, and the host may load another document meanwhile: what the store has by then is not
// what was asked for. Runs without a DOM.

import type { Document } from '../model';
import type { DocumentStore, Frozen } from '../store';

export interface HeldDocument {
  /** The document as it is by now, or as it last was when another one has been loaded since. */
  readonly document: Frozen<Document>;
  /** Stays with the document as it is: later changes no longer count. */
  release(): void;
}

/** Follows the document `store` has now, through its changes but not to another document. */
export function holdDocument(store: DocumentStore): HeldDocument {
  let document = store.document;
  const { version } = store;
  const release = store.on('change', (event) => {
    // From before: what listeners change is told in order, so held inside one, events of older
    // documents can still be on their way.
    if (event.version <= version) return;
    if (event.loaded) release();
    else document = event.document;
  });
  return {
    get document() {
      return document;
    },
    release,
  };
}
