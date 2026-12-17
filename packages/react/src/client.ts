// Where the wrapper runs. On the server nothing is mounted: effects don't run there, and React
// warns about useLayoutEffect, so the layout effects fall back to useEffect outside a browser.
import { useEffect, useLayoutEffect } from 'react';

/** useLayoutEffect in a browser, useEffect on the server (where neither runs). */
export const useClientLayoutEffect: typeof useEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;
