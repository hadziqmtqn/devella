// Whom a store keeps the pictures of a `.devella` file for until its document is open (adoption.ts).
// The page may go away before it says what becomes of them, so the name tells how old it is: a
// store that outlives the page can let go of what was left behind. Runs without a DOM.

import { newId } from '../model';

/** What the name of every stand-in begins with; no document's id does. */
export const STAND_IN = 'devella-opening:';

export const newStandIn = (now: number = Date.now()): string => newId(`${STAND_IN}${now}:`);

/**
 * How long ago stand-in `owner` was made, in ms; null when `owner` is a document. For an
 * `AssetStore` with `handOver`: files kept for a stand-in from a day ago or more are nobody's.
 */
export function standInAge(owner: string, now: number = Date.now()): number | null {
  const made = owner.startsWith(STAND_IN) ? /^\d+(?=:)/.exec(owner.slice(STAND_IN.length)) : null;
  return made && now - Number(made[0]);
}
