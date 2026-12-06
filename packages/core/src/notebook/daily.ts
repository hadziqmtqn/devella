// Daily: Date and Top priority lines on top, a schedule from 7 to 21 on the left, a to-do list
// with checkboxes on the right, and lined Notes at the bottom.

import type { RuleRegion } from '../ruled/rules';
import { crisp, hLine, oneLine, roundRect, vLine, writingLines } from './paths';
import { HEADER, type NotebookLayout, type PaperLabel } from './types';

const MARGIN = 36;
/** The schedule's first hour, and how many hours it has (7 to 21). */
const FIRST_HOUR = 7;
const HOURS = 15;
/** The baseline of the Date and Top priority lines. */
const TITLE_LINE = 52;

export function dailyLayout(width: number, height: number, spacing: number): NotebookLayout {
  const m = MARGIN;
  const top = HEADER;
  const mid = Math.round(width * 0.56);
  const notesY = Math.round(height * 0.74);
  const h0 = top + 40;
  // Whole pixels, so every hour line and the rules text snaps to fall on the same pixels.
  const row = Math.max(1, Math.floor((notesY - 20 - h0) / HOURS));
  const task = Math.max(30, Math.floor(row * 0.92));
  const tasks = Math.max(0, Math.floor((notesY - 20 - h0) / task));

  let light = hLine(m + 46, mid - 24, TITLE_LINE) + hLine(mid + 112, width - m, TITLE_LINE);
  let strong = hLine(m, width - m, top) + hLine(m, width - m, notesY);
  const labels: PaperLabel[] = [
    { x: m, y: 50, kind: 'heading', key: 'paper.label.date' },
    { x: mid + 8, y: 50, kind: 'heading', key: 'paper.label.topPriority' },
    { x: m, y: top + 26, kind: 'heading', key: 'paper.label.schedule' },
    { x: mid + 8, y: top + 26, kind: 'heading', key: 'paper.label.todo' },
    { x: m, y: notesY + 24, kind: 'heading', key: 'paper.label.notes' },
  ];
  for (let i = 0; i <= HOURS; i += 1) light += hLine(m, mid - 16, h0 + i * row);
  for (let i = 0; i < HOURS; i += 1) {
    const y = h0 + i * row + row * 0.66;
    labels.push({
      x: m + 2,
      y,
      kind: 'hour',
      key: 'paper.label.hour',
      params: { hour: FIRST_HOUR + i },
    });
  }
  strong += vLine(m + 30, h0, h0 + HOURS * row);
  for (let i = 0; i < tasks; i += 1) {
    const y = h0 + i * task;
    strong += roundRect(mid + 8, y + task - 20, 13, 13, 2.5);
    light += hLine(mid + 30, width - m, y + task - 6);
  }
  // The notes' lines start 8 px below the divider and stop 24 px above the edge.
  const noteLines = writingLines(
    { x1: m, x2: width - m, y1: notesY + 8, y2: height - 24 },
    spacing,
    m + 4,
  );
  light += noteLines.d;

  const regions: (RuleRegion | null)[] = [
    oneLine({ x1: m, x2: mid - 16, y1: 0, y2: top }, TITLE_LINE, spacing, m + 50),
    oneLine({ x1: mid, x2: width, y1: 0, y2: top }, TITLE_LINE, spacing, mid + 116),
    {
      x1: m,
      x2: mid - 16,
      y1: h0,
      y2: h0 + HOURS * row,
      spacing: row,
      first: crisp(h0 + row),
      last: crisp(h0 + HOURS * row),
      left: m + 38,
    },
    tasks > 0
      ? {
          x1: mid,
          x2: width,
          y1: h0,
          y2: notesY,
          spacing: task,
          first: crisp(h0 + task - 6),
          last: crisp(h0 + (tasks - 1) * task + task - 6),
          left: mid + 32,
        }
      : null,
    noteLines.region && { ...noteLines.region, y1: notesY, y2: height },
  ];
  return {
    light,
    strong,
    labels,
    regions: regions.filter((r): r is RuleRegion => !!r),
  };
}
