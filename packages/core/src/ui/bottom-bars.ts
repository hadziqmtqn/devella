// The bars on the bottom edge, kept clear of the watermark (clearance.ts): the zoom bar, and
// reading mode's, whose lift the editor is told so that it fits the page above it.

import type { Editor } from '../api';
import { type BottomBar, keepClearOfWatermark } from './clearance';
import { READING_BAR_BOTTOM, type ReadingBar } from './reading';
import { ZOOM_BAR_BOTTOM } from './zoom';

export interface BottomBars {
  /** Measures again: the insets changed. */
  check(): void;
  /** Calls `listener` with how far the reading bar is lifted, px, each time it is measured. */
  onReadingLift(listener: (lift: number) => void): void;
  stop(): void;
}

/** Keeps the bars there are clear of the watermark in `container`. */
export function mountBottomBars(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  { zoom, reading }: { zoom: HTMLElement | null; reading: ReadingBar | null },
): BottomBars {
  let lifted: (lift: number) => void = () => {};
  const bars: BottomBar[] = [];
  if (zoom) bars.push({ element: zoom, bottom: ZOOM_BAR_BOTTOM });
  if (reading) {
    const { bar: element, reach } = reading;
    bars.push({ element, bottom: READING_BAR_BOTTOM, reach, onLift: (lift) => lifted(lift) });
  }
  const { check, stop } = keepClearOfWatermark(root, container, bars);
  // As the reading bar shows, not a frame later: the page is fitted above it before it is drawn.
  const off = reading ? editor.on('readingchange', check) : null;
  return {
    check,
    onReadingLift(listener) {
      lifted = listener;
    },
    stop() {
      off?.();
      stop();
    },
  };
}
