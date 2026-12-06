// What a notebook layout is made of (layout.ts lays them out), and the sizes they share.

import type { RuleRegion } from '../ruled/rules';

/** Words printed on the paper, as a translation key and its numbers (an hour of the day). */
export interface PaperLabel {
  x: number;
  y: number;
  /** `heading`: small capitals (CUES, TO DO…); `hour`: the schedule's hours. */
  kind: 'heading' | 'hour';
  key: string;
  params?: Record<string, number>;
}

export interface NotebookLayout {
  /** Writing lines, drawn in the paper's line colour. */
  light: string;
  /** Frames and dividers, drawn a little stronger. */
  strong: string;
  labels: PaperLabel[];
  /** Where text sits on lines, in the sheet's own coordinates. */
  regions: RuleRegion[];
}

/** Space above the layouts' body: the title band, as tall as Lined paper's. */
export const HEADER = 96;
/** Line spacing inside Weekly's day boxes (the spec's "Tiap 28 px di dalam kotak"). */
export const WEEKLY_SPACING = 28;
