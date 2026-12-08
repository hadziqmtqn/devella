// What the settings panel holds, as data: titled sections of rows, each row a label and its
// buttons. The panel is the bubble in full, so it is built from the bubble's own entries
// (bubble/model.ts): a chip, which in the bubble opens one row of choices, becomes a labelled row
// with every choice showing. Pure.

import { choiceChip } from '../bubble/contents/chips';
import type { BarButton, BarChip, BarEntry, BarField, BarPicker, BarSize } from '../bubble/model';

/**
 * What a row can hold: buttons (toggles, swatches), the colour picker, a text field, the free
 * text size control.
 */
export type RowEntry = BarButton | BarPicker | BarField | BarSize;

export interface PanelRow {
  id: string;
  /** Shown above the row; none for a row that continues the one before (bold, underline). */
  label?: string;
  entries: readonly RowEntry[];
  /** Short choices that share the row's width evenly (a segmented control). */
  segmented?: boolean;
}

export interface PanelSection {
  id: string;
  rows: readonly PanelRow[];
}

/** A chip's choices as a row of toggles under the chip's label. */
export function chipRow(chip: BarChip): PanelRow {
  const entries: BarButton[] = chip.choices.map((choice) => ({
    kind: 'button',
    id: choice.id,
    label: choice.label,
    face: choice.face,
    pressed: choice.checked,
    run: choice.run,
  }));
  return {
    id: chip.id,
    label: chip.label,
    entries,
    segmented: entries.every((e) => !('color' in e.face)),
  };
}

/** The text size chip as a row: the free size control under the chip's label (Text size). */
export function sizeRow(size: BarSize): PanelRow {
  return { id: size.id, label: size.label, entries: [size] };
}

/**
 * The bubble's groups as rows: each chip and each field gets a row of its own; the buttons of a
 * group (bold and underline, add row and add column) share one, under `label` when given.
 */
export function groupRows(groups: readonly (readonly BarEntry[])[], label?: string): PanelRow[] {
  const rows: PanelRow[] = [];
  for (const group of groups) {
    let buttons: RowEntry[] = [];
    const flush = () => {
      if (buttons.length === 0) return;
      const id = buttons.map((b) => b.id).join('+');
      rows.push({ id, ...(label ? { label } : {}), entries: buttons });
      buttons = [];
    };
    for (const entry of group) {
      if (entry === 'sep') continue;
      if (entry.kind === 'chip') {
        flush();
        rows.push(chipRow(entry));
      } else if (entry.kind === 'size') {
        flush();
        rows.push(sizeRow(entry));
      } else if (entry.kind === 'field') {
        flush();
        rows.push({ id: entry.id, label: entry.label, entries: [entry] });
      } else {
        buttons.push(entry);
      }
    }
    flush();
  }
  return rows;
}

/** A row of named choices, written out. */
export function textChoices<T>(
  id: string,
  label: string,
  options: readonly (readonly [T, string])[],
  current: T | undefined,
  apply: (value: T) => void,
): PanelRow {
  return chipRow(
    choiceChip(
      id,
      label,
      options.map(([value, text]) => ({ value, label: text, face: { text } })),
      current,
      apply,
    ),
  );
}

/** A section of `rows`, or nothing when it has none. */
export function section(id: string, rows: readonly (PanelRow | null)[]): PanelSection[] {
  const kept = rows.filter((row): row is PanelRow => row !== null && row.entries.length > 0);
  return kept.length > 0 ? [{ id, rows: kept }] : [];
}
