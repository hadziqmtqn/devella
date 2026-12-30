// The asset store an element gives its editor. A host may set `assets` again while the canvas is
// on the page (a React app does, with a new object each render that holds the current session), so
// every call goes to the store set by then.

import type { AssetStore } from '@devella/core';

/** A store that hands each call on to the one `current` gives at that moment. */
export function latestAssets(current: () => AssetStore): AssetStore {
  return {
    get kind() {
      return current().kind;
    },
    put: (file, meta) => current().put(file, meta),
    get: (ref) => current().get(ref),
    // Without `retain` the store keeps every file; the editor still lets go of its own copies.
    retain: async (owner, used) => {
      await current().retain?.(owner, used);
    },
  };
}
