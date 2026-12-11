// Chips the bubble's contents share: colour, size, font and choice chips, and what each needs to
// know about the selection. Each chip opens a sub-bubble of choices; picking one applies it.

import type { Editor } from '../../../api';
import { INK_NAMES } from '../../../color';
import type { DrawingTool } from '../../../drawing/settings';
import { BUNDLED_FONTS } from '../../../fonts';
import type { Translate } from '../../../i18n';
import type { Element } from '../../../model';
import type { Frozen } from '../../../store';
import { shared } from '../../context-menu/items/common';
import { FONT_PX_MAX, FONT_PX_MIN, formatFontPx } from '../../controls/font-px';
import { thicknessRange } from '../../controls/thickness-px';
import type { ShownFill } from '../../props/fill-shown';
import type { BarButton, BarChip, BarChoice, BarSize, Face, FavoriteRow } from '../model';

/** What the bubble is built from: the editor, and the selected elements and their ids. */
export interface BubbleContext {
  readonly editor: Editor;
  readonly t: Translate;
  readonly ids: readonly string[];
  readonly elements: readonly Frozen<Element>[];
}

export { shared };

/** A colour's name for assistive technology: Automatic, None, an ink swatch's name, or its hex. */
export function colorName(t: Translate, color: string | null): string {
  if (color === null) return t('bubble.color.none');
  if (color === 'auto') return t('bubble.color.auto');
  const ink = INK_NAMES[color.toLowerCase()];
  return ink ? t(`color.ink.${ink}`) : color;
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? null)?.toLowerCase() === (b ?? null)?.toLowerCase();

/**
 * A chip showing the colour in use that opens a row of `colors`; `shown` is how a colour is drawn
 * (a fill's dark tone on a dark desk), which the dots show.
 */
export function colorChip(
  context: BubbleContext,
  id: string,
  label: string,
  colors: readonly (string | null)[],
  current: string | null | undefined,
  apply: (color: string | null) => void,
  shown: ShownFill = (color) => color,
): BarChip {
  const { t } = context;
  return {
    kind: 'chip',
    id,
    label,
    face: { color: current === undefined ? 'auto' : shown(current) },
    choices: colors.map((color) => ({
      id: `${id}-${color ?? 'none'}`,
      label: colorName(t, color),
      face: { color: shown(color) },
      checked: current !== undefined && same(color, current),
      run: () => apply(color),
    })),
  };
}

/** What the colour picker starts at when the colour in use is not a hex (the prototype's). */
const PICKER_START = '#9b7bff';

/**
 * `colorChip` with the favourite colours under its presets: picking one applies it, "+" saves a
 * new one from the colour picker and applies it, Edit / Done removes some.
 */
export function favoriteColorChip(
  context: BubbleContext,
  id: string,
  label: string,
  colors: readonly (string | null)[],
  current: string | null | undefined,
  apply: (color: string | null) => void,
  shown: ShownFill = (color) => color,
): BarChip {
  const chip = colorChip(context, id, label, colors, current, apply, shown);
  return { ...chip, favorites: favoriteRow(context, id, current, apply, shown) };
}

function favoriteRow(
  context: BubbleContext,
  id: string,
  current: string | null | undefined,
  apply: (color: string | null) => void,
  shown: ShownFill,
): FavoriteRow {
  const { editor, t } = context;
  const colors = editor.getFavoriteColors();
  return {
    choices: colors.map((color) => ({
      id: `${id}-fav-${color}`,
      label: colorName(t, color),
      face: { color: shown(color) },
      checked: current !== undefined && same(color, current),
      run: () => apply(color),
    })),
    colors,
    value: current && /^#[0-9a-f]{6}$/i.test(current) ? current.toLowerCase() : PICKER_START,
    labels: {
      title: t('favorites.title'),
      add: t('favorites.add'),
      edit: t('favorites.edit'),
      done: t('favorites.done'),
      remove: colors.map((color) => t('favorites.remove', { color: colorName(t, color) })),
      saved: t('favorites.saved'),
      already: t('favorites.already'),
    },
    save(color) {
      const { added, color: saved } = editor.addFavoriteColor(color);
      if (saved) apply(saved);
      return added;
    },
    remove: (color) => {
      editor.removeFavoriteColor(color);
    },
  };
}

/** A chip of named choices; its face is the choice in use (or `face` when they differ). */
export function choiceChip<T>(
  id: string,
  label: string,
  options: readonly { value: T; label: string; face: Face }[],
  current: T | undefined,
  apply: (value: T) => void,
  face?: Face,
): BarChip {
  const shown = options.find((o) => o.value === current);
  const choices: BarChoice[] = options.map((o) => ({
    id: `${id}-${String(o.value)}`,
    label: o.label,
    face: o.face,
    checked: o.value === current,
    run: () => apply(o.value),
  }));
  return { kind: 'chip', id, label, face: shown?.face ?? face ?? { text: '–' }, choices };
}

/**
 * The thickness chip of a pen or highlighter (or the width of washi tape; prototype
 * `thickStepper`): its face is the size in px, its sub-bubble (or panel row) the px control over
 * the tool's range. `label` names the chip; `what` names the control ("Pen thickness").
 */
export function thicknessChip(
  context: BubbleContext,
  tool: DrawingTool,
  label: string,
  what: string,
  current: number | undefined,
  apply: (size: number, gesture?: string) => void,
): BarSize {
  const { t } = context;
  const range = thicknessRange(tool);
  return {
    kind: 'size',
    id: 'thickness',
    label,
    face: { text: current === undefined ? '–' : range.format(current) },
    value: current,
    range,
    labels: {
      field: t('thickness.px', { what }),
      fieldTip: t('thickness.pxTip', { what, min: range.min, max: range.max }),
      unit: t('bubble.sizeUnit'),
      slider: t('thickness.slider', { what }),
      smaller: t('thickness.thinner'),
      larger: t('thickness.thicker'),
    },
    apply,
  };
}

/**
 * The text size chip (prototype `pxStepper`): its face is the size in px; its row is the free
 * size control.
 */
export function fontSizeChip(
  context: BubbleContext,
  current: number | undefined,
  apply: (size: number, gesture?: string) => void,
): BarSize {
  const { t } = context;
  const text = current === undefined ? '–' : formatFontPx(current);
  return {
    kind: 'size',
    id: 'size',
    label: t('bubble.size'),
    face: { text },
    value: current,
    labels: {
      field: t('bubble.sizePx'),
      fieldTip: t('bubble.sizePxTip', { min: FONT_PX_MIN, max: FONT_PX_MAX }),
      unit: t('bubble.sizeUnit'),
      slider: t('bubble.sizeSlider'),
      smaller: t('bubble.sizeSmaller'),
      larger: t('bubble.sizeLarger'),
    },
    apply,
  };
}

/** Thickness bars, thin to thick: 2, 4, 6 and 9 px (the prototype's). */
export function barHeight(step: number): number {
  return [2, 4, 6, 9][step] ?? 9;
}

/** The font families to offer: the bundled ones, each once. */
export function fontNames(): string[] {
  return [...new Set(BUNDLED_FONTS.map((font) => font.name))];
}

/** "Aa" in the font in use; its list writes each font's name in that font, one per row. */
export function fontChip(
  context: BubbleContext,
  current: string | undefined,
  apply: (font: string) => void,
): BarChip {
  const { t } = context;
  const options = fontNames().map((name) => ({
    value: name,
    label: name,
    face: { text: name, font: name },
  }));
  const chip = choiceChip('font', t('bubble.font'), options, current, apply);
  return { ...chip, face: { text: 'Aa', font: current }, list: true };
}

/** A toggle button. */
export function toggle(
  id: string,
  label: string,
  face: Face,
  pressed: boolean,
  run: () => void,
): BarButton {
  return { kind: 'button', id, label, face, pressed, run };
}

/** A plain button. */
export function action(id: string, label: string, face: Face, run: () => void): BarButton {
  return { kind: 'button', id, label, face, run };
}
