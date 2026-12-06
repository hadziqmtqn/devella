// The notebook layouts (Cornell, Daily, Weekly) as data: path data for their faint writing lines
// and their stronger frames, the small headings printed on the paper, and the regions text snaps
// to. One description for drawing on screen, in exports and for snapping, so they always agree.
// Pure math on a sheet's size, without a DOM.

import type { PaperTemplate, Sheet } from '../model';
import type { Frozen } from '../store';
import { cornellLayout } from './cornell';
import { dailyLayout } from './daily';
import type { NotebookLayout } from './types';
import { weeklyLayout } from './weekly';

export { HEADER, type NotebookLayout, type PaperLabel, WEEKLY_SPACING } from './types';

export type NotebookTemplate = 'cornell' | 'daily' | 'weekly';

/** Whether paper `template` is one of the notebook layouts. */
export function isNotebook(template: PaperTemplate): template is NotebookTemplate {
  return template === 'cornell' || template === 'daily' || template === 'weekly';
}

const builders: Record<
  NotebookTemplate,
  (width: number, height: number, spacing: number) => NotebookLayout
> = {
  cornell: cornellLayout,
  daily: dailyLayout,
  weekly: weeklyLayout,
};

const cache = new Map<string, NotebookLayout>();
const CACHE_LIMIT = 64;

/**
 * The layout of a sheet with a notebook template, or null for other paper. Laid out once per
 * template, size and spacing.
 */
export function notebookLayout(sheet: Frozen<Sheet>): NotebookLayout | null {
  const { template } = sheet.paper;
  if (!isNotebook(template) || !(sheet.width > 0) || !(sheet.height > 0)) return null;
  const spacing = Math.max(8, Math.round(sheet.paper.spacing) || 32);
  const key = `${template}|${sheet.width}|${sheet.height}|${spacing}`;
  let layout = cache.get(key);
  if (!layout) {
    layout = builders[template](sheet.width, sheet.height, spacing);
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, layout);
  }
  return layout;
}
