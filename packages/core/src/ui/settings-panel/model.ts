// What the settings panel holds, as data: titled sections of rows, each row a label and its
// buttons, or a line of help. Rows reuse the bubble's chip builders (bubble/contents/chips.ts): a
// chip, which in the bubble opens one row of choices, becomes a labelled row with every choice
// showing. Pure.

import { choiceChip } from '../bubble/contents/chips';
import type { BarButton, BarChip, BarField, BarPicker, BarSize } from '../bubble/model';

/**
 * What a row can hold: buttons (toggles, swatches), the colour picker, a text field, the free
 * text size control.
 */
export type RowEntry = BarButton | BarPicker | BarField | BarSize;

export interface PanelRow {
  id: string;
  /** Shown above the row; none for the footer or a row that continues the one before. */
  label?: string;
  /** The second line of the row before (vertical alignment under horizontal), 6 px under it. */
  continues?: boolean;
  entries: readonly RowEntry[];
  /** Short choices that share the row's width evenly, on one line (a segmented control). */
  segmented?: boolean;
  /** A segmented control of many choices, four to a line (paper templates and sizes). */
  grid?: boolean;
  /** A line of help instead of controls (the prototype's hints). */
  hint?: string;
  /** A colour row: folds to one line, unfolds with its favourites footer (palette/). */
  palette?: PanelPalette;
}

/** What a colour row adds to its swatches (`entries`). */
export interface PanelPalette {
  /** Unfolded: every colour, wrapped, and the footer. */
  open: boolean;
  /** Some colours hide while folded. */
  more: boolean;
  toggle(): void;
  /** The favourites among `entries`: entry id → colour. */
  favorites: ReadonlyMap<string, string>;
  /** Edit mode: pressing a favourite removes it. */
  editing: boolean;
  setEditing(on: boolean): void;
  /** What the colour picker starts at. */
  value: string;
  /** Saves `color` as a favourite and applies it. */
  save(color: string): void;
  remove(color: string): void;
  labels: PaletteLabels;
}

export interface PaletteLabels {
  more: string;
  fewer: string;
  title: string;
  add: string;
  edit: string;
  done: string;
  /** "Remove {color} from favorites" per favourite entry id. */
  remove: ReadonlyMap<string, string>;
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

/** A line of help. */
export function hintRow(id: string, text: string): PanelRow {
  return { id, hint: text, entries: [] };
}

/** A section of `rows`, or nothing when it has none. */
export function section(id: string, rows: readonly (PanelRow | null)[]): PanelSection[] {
  const kept = rows.filter(
    (row): row is PanelRow => row !== null && (row.entries.length > 0 || row.hint !== undefined),
  );
  return kept.length > 0 ? [{ id, rows: kept }] : [];
}
