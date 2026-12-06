// Cornell: a title and date band, a Cues column (30% of the width) on the left, Notes on the
// right, and a Summary box over the bottom 20%. Writing lines every `spacing` px in every area.

import type { RuleRegion } from '../ruled/rules';
import { hLine, oneLine, vLine, writingLines } from './paths';
import { HEADER, type NotebookLayout } from './types';

/** Where the date line starts, from the right edge. */
const DATE_WIDTH = 200;

export function cornellLayout(width: number, height: number, spacing: number): NotebookLayout {
  const top = Math.min(HEADER, height);
  const cue = Math.round(width * 0.3);
  const summary = Math.max(top, Math.round(height * 0.8));
  const dateX = width - DATE_WIDTH;
  const dateY = top - 30;

  const body = writingLines({ x1: 0, x2: cue, y1: top, y2: summary }, spacing, 16, 0, width);
  const notes = writingLines({ x1: cue, x2: width, y1: top, y2: summary }, spacing, cue + 16);
  const bottom = writingLines({ x1: 0, x2: width, y1: summary, y2: height }, spacing, 16);

  const regions: (RuleRegion | null)[] = [
    oneLine({ x1: 0, x2: dateX - 10, y1: 0, y2: top }, top, spacing, 28),
    oneLine({ x1: dateX - 10, x2: width, y1: 0, y2: top }, dateY, spacing, dateX),
    body.region,
    notes.region,
    bottom.region,
  ];
  return {
    // The body's lines run across both columns, under the divider.
    light: body.d + bottom.d + hLine(dateX, width - 32, dateY),
    strong: hLine(0, width, top) + vLine(cue, top, summary) + hLine(0, width, summary),
    labels: [
      { x: 28, y: top - 34, kind: 'heading', key: 'paper.label.topic' },
      { x: dateX, y: top - 40, kind: 'heading', key: 'paper.label.date' },
      { x: 16, y: top + 20, kind: 'heading', key: 'paper.label.cues' },
      { x: cue + 16, y: top + 20, kind: 'heading', key: 'paper.label.notes' },
      { x: 16, y: summary + 20, kind: 'heading', key: 'paper.label.summary' },
    ],
    regions: regions.filter((r): r is RuleRegion => r !== null),
  };
}
