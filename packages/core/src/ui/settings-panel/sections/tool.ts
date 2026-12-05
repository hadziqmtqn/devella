// The panel's sections for a drawing tool: what its strip holds (strip/model.ts), laid out as
// rows: colours with the recent ones and the picker, thickness, and for washi tape its pattern and
// recall cover. Pure.

import type { BarEntry } from '../../bubble/model';
import { type StripContext, stripEntries } from '../../strip/model';
import { groupRows, type PanelRow, type PanelSection, type RowEntry, section } from '../model';

export function toolSections(context: Omit<StripContext, 'more'>): PanelSection[] {
  const { t } = context;
  const entries = stripEntries({ ...context, more: () => {} });
  const colors: RowEntry[] = [];
  const sizes: RowEntry[] = [];
  const rest: BarEntry[] = [];
  for (const entry of entries) {
    if (entry === 'sep' || entry.id === 'more') continue;
    if (entry.kind === 'chip') rest.push(entry);
    else if (entry.kind === 'picker' || /^(color|recent)-/.test(entry.id)) colors.push(entry);
    else if (entry.id.startsWith('size-')) sizes.push(entry);
    else rest.push(entry);
  }
  const rows: PanelRow[] = [
    { id: 'color', label: t('panel.color'), entries: colors },
    { id: 'thickness', label: t('bubble.thickness'), entries: sizes, segmented: true },
    ...groupRows([rest], t('bubble.cover')),
  ];
  return section('tool', rows);
}
