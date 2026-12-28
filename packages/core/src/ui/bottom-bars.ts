// The bars on the bottom edge, kept clear of the watermark (clearance.ts): the zoom bar, and
// reading mode's, which stands at the side in a low editor (reading/side.ts). The editor is told
// where that one is, so that it fits the page clear of it.

import type { Editor } from '../api';
import type { ReadingBarPlace } from '../reading';
import { type BottomBar, type Corner, keepClearOfWatermark } from './clearance';
import { READING_BAR_BOTTOM, type ReadingBar } from './reading';
import { ZOOM_BAR_BOTTOM } from './zoom';

export interface BottomBars {
  /** Measures again: the insets changed. */
  check(): void;
  /** Calls `listener` with where the reading bar is, each time it is measured. */
  onReadingBar(listener: (place: ReadingBarPlace) => void): void;
  stop(): void;
}

/** Keeps the bars there are clear of the watermark in `container`. */
export function mountBottomBars(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  { zoom, reading }: { zoom: HTMLElement | null; reading: ReadingBar | null },
): BottomBars {
  let placed: (place: ReadingBarPlace) => void = () => {};
  const bars: BottomBar[] = [];
  if (zoom) bars.push({ element: zoom, bottom: ZOOM_BAR_BOTTOM });
  if (reading) {
    const { bar: element, reach, place, left } = reading;
    const onMeasured = (lift: number, corner: Corner) => {
      const width = left();
      // Messages keep to the right of it (toast/index.ts).
      root.style.setProperty('--dv-bar-left', `${width}px`);
      placed(width ? { at: 'left', width, corner } : { at: 'bottom', lift });
    };
    bars.push({ element, bottom: READING_BAR_BOTTOM, reach, place, onMeasured });
  }
  const { check, stop } = keepClearOfWatermark(root, container, bars);
  // As the reading bar shows, not a frame later: the page is fitted above it before it is drawn.
  const off = reading ? editor.on('readingchange', check) : null;
  return {
    check,
    onReadingBar(listener) {
      placed = listener;
    },
    stop() {
      off?.();
      stop();
    },
  };
}
