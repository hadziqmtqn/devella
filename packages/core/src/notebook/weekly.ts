// Weekly: seven day boxes and a Notes box, in 2 columns on a portrait page and 4 on a landscape
// one, with writing lines every 28 px inside each box, under a "Week of" line.

import type { RuleRegion } from '../ruled/rules';
import { hLine, oneLine, roundRect, writingLines } from './paths';
import { HEADER, type NotebookLayout, type PaperLabel, WEEKLY_SPACING } from './types';

const MARGIN = 32;
const GAP = 14;
const BOXES = [
  'paper.label.monday',
  'paper.label.tuesday',
  'paper.label.wednesday',
  'paper.label.thursday',
  'paper.label.friday',
  'paper.label.saturday',
  'paper.label.sunday',
  'paper.label.notes',
] as const;

export function weeklyLayout(width: number, height: number, _spacing: number): NotebookLayout {
  const m = MARGIN;
  const top = HEADER;
  const step = WEEKLY_SPACING;
  const cols = width > height ? 4 : 2;
  const rows = BOXES.length / cols;
  const bw = (width - 2 * m - GAP * (cols - 1)) / cols;
  const bh = (height - top - m - GAP * (rows - 1)) / rows;

  let light = hLine(m + 66, Math.min(width - m, m + 340), 52);
  let strong = '';
  const labels: PaperLabel[] = [{ x: m, y: 50, kind: 'heading', key: 'paper.label.weekOf' }];
  const regions: RuleRegion[] = [oneLine({ x1: m, x2: width, y1: 0, y2: top }, 52, step, m + 70)];
  BOXES.forEach((key, i) => {
    const x = m + (i % cols) * (bw + GAP);
    const y = top + Math.floor(i / cols) * (bh + GAP);
    strong += roundRect(x, y, bw, bh, 8);
    labels.push({ x: x + 12, y: y + 22, kind: 'heading', key });
    const lines = writingLines(
      { x1: x, x2: x + bw, y1: y + 32, y2: y + bh },
      step,
      x + 12,
      x + 10,
      x + bw - 10,
    );
    light += lines.d;
    // Text snaps anywhere in the box, its label band included.
    if (lines.region) regions.push({ ...lines.region, y1: y });
  });
  return { light, strong, labels, regions };
}
