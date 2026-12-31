// Calls to an asset store take turns. A store behind a server is asked for many files at once when
// a document opens or a `.devella` file is read: sent all together on a slow connection, each one
// gets a sliver of it, and they all run into the store's time limit where a few at a time would
// each have been well within theirs. A call counts from when its turn comes. Runs without a DOM.

/** Calls at once: what browsers open to one server over HTTP/1.1. */
export const STORE_CALLS = 6;

/** Runs the work it is given at most `limit` at a time; the rest starts in the order it came. */
export function takeTurns(limit: number = STORE_CALLS): <T>(work: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (work) => {
    // Whoever ends hands its turn on, so `running` stays as it is then.
    if (running >= limit) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
