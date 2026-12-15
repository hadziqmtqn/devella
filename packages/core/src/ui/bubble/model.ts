// What the bubble and the tool strip hold, as data: buttons, chips that open a sub-bubble of
// choices, a colour picker, and separators. Built per selection or tool (contents/, strip/model.ts) and
// drawn by bar.ts. Pure.

import type { PxRange } from '../controls/font-px';
import type { PxStepperLabels } from '../controls/px-stepper';
import type { IconName } from '../toolbar/icons';
import type { BubbleIconName } from './icons';
import type { PanelIconName } from './icons-panel';

/** What a button or choice shows. */
export type Face =
  /** An icon, with a short text after it when given (the panel's "15°", "Portrait"). */
  | { icon: BubbleIconName | IconName | PanelIconName; text?: string }
  /** Text, in `font` when given (the font list writes each name in its own font). */
  | { text: string; font?: string }
  /** A colour dot: hex, `auto` (half dark, half light) or null (none, struck through). */
  | { color: string | null }
  /** A thickness bar, `px` tall. */
  | { bar: number };

/** One choice in a chip's sub-bubble. */
export interface BarChoice {
  id: string;
  label: string;
  face: Face;
  checked: boolean;
  run(): void;
}

export interface BarButton {
  kind: 'button';
  id: string;
  label: string;
  face: Face;
  /** A toggle that is on (bold, pin), or the swatch in use. */
  pressed?: boolean;
  /** The red delete button. */
  danger?: boolean;
  /** Shown but can't be pressed (Delete row with no active cell). */
  disabled?: boolean;
  run(): void;
}

/**
 * A small button that opens its choices in a sub-bubble under the bar; picking one closes it.
 * The settings panel shows them as a row instead.
 */
export interface BarChip {
  kind: 'chip';
  id: string;
  label: string;
  face: Face;
  choices: readonly BarChoice[];
  /** One choice per row with a check on the one in use (the font menu), not a row of buttons. */
  list?: boolean;
  /** A colour chip's favourites row under its choices (prototype `.eb-favs`). */
  favorites?: FavoriteRow;
}

/**
 * The favourite colours under a colour chip's presets: one list shared by every palette and kept
 * in the document, "+" to save a new one from the colour picker, and Edit / Done to remove some.
 */
export interface FavoriteRow {
  /** The favourites as choices; picking one applies it. */
  choices: readonly BarChoice[];
  /** Their colours, `#rrggbb`, in the same order. */
  colors: readonly string[];
  /** What the colour picker starts at: the colour in use, when it is a hex. */
  value: string;
  labels: FavoriteLabels;
  /** Saves `color` as a favourite and applies it. True when it was not a favourite yet. */
  save(color: string): boolean;
  /** Removes a favourite. */
  remove(color: string): void;
}

export interface FavoriteLabels {
  title: string;
  add: string;
  edit: string;
  done: string;
  /** The remove badge's name for each favourite, in `choices` order. */
  remove: readonly string[];
  saved: string;
  already: string;
}

/**
 * A chip whose sub-bubble is the free text size control (controls/px-stepper.ts): a px field, a
 * slider and − and +. − and + keep it open.
 */
export interface BarSize {
  kind: 'size';
  id: string;
  label: string;
  face: Face;
  /** The size in use, px, or undefined when the blocks differ. */
  value: number | undefined;
  labels: PxStepperLabels;
  /** The range and steps; text size when left out. */
  range?: PxRange;
  /** Applies `size`; calls with the same `gesture` are one slider drag (one undo step). */
  apply(size: number, gesture?: string): void;
}

/** A text field in its own sub-bubble (a link address): Enter applies it. */
export interface BarField {
  kind: 'field';
  id: string;
  label: string;
  face: Face;
  pressed?: boolean;
  value: string;
  placeholder: string;
  /** Applies the text typed; an empty field removes it. */
  apply(value: string): void;
  /** Suggestions for the text typed (page links), listed under it; picking one applies it. */
  suggest?(value: string): readonly string[];
  /** Esc closed the field without applying it. */
  cancel?(): void;
}

/** A colour picker (the browser's own), shown as a rainbow dot. */
export interface BarPicker {
  kind: 'picker';
  id: string;
  label: string;
  /** `#rrggbb`. */
  value: string;
  /** The colour in use is `value`, one of no preset: the dot shows it, ringed. */
  pressed?: boolean;
  pick(color: string): void;
}

export type BarEntry = BarButton | BarChip | BarSize | BarField | BarPicker | 'sep';

/** The entries with separators only between groups: none first, last or twice in a row. */
export function joinGroups(groups: readonly (readonly BarEntry[])[]): BarEntry[] {
  const out: BarEntry[] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    if (out.length > 0) out.push('sep');
    out.push(...group);
  }
  return out;
}
