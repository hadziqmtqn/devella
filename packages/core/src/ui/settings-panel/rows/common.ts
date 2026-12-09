// Building blocks of the panel's rows: a segmented row of choices, a row of colour swatches with
// the browser's colour picker as the last one (the prototype's `customSwatch`), and a button.
// Pure: builds data.

import { colorName } from '../../bubble/contents/chips';
import type { BarButton, BarPicker, Face } from '../../bubble/model';
import type { ShownFill } from '../../props/fill-shown';
import type { Prop, PropScope, PropValues } from '../../props/scope';
import type { PanelRow, RowEntry } from '../model';

/** One choice of a segmented row. */
export interface Choice<T> {
  value: T;
  /** Its name, for assistive technology and the tooltip. */
  label: string;
  face: Face;
}

export function button(
  id: string,
  label: string,
  face: Face,
  run: () => void,
  extra: Partial<Pick<BarButton, 'pressed' | 'danger'>> = {},
): BarButton {
  return { kind: 'button', id, label, face, run, ...extra };
}

/** A segmented row of `options`; the one equal to `current` is pressed. */
export function choiceRow<T>(
  id: string,
  label: string | undefined,
  options: readonly Choice<T>[],
  current: T | undefined,
  apply: (value: T) => void,
): PanelRow {
  return {
    id,
    ...(label === undefined ? {} : { label }),
    segmented: true,
    entries: options.map((o) =>
      button(`${id}-${String(o.value)}`, o.label, o.face, () => apply(o.value), {
        pressed: o.value === current,
      }),
    ),
  };
}

/** A segmented row for `prop` of `scope`. */
export function propRow<P extends Prop>(
  scope: PropScope,
  prop: P,
  id: string,
  label: string,
  options: readonly Choice<PropValues[P]>[],
): PanelRow {
  return choiceRow(id, label, options, scope.value(prop), (v) => scope.set(prop, v));
}

/** The picker's colour when the one in use is not a hex colour (the prototype's). */
const PICKER_DEFAULT = '#9b7bff';
const HEX = /^#[0-9a-f]{6}$/i;
const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? null)?.toLowerCase() === (b ?? null)?.toLowerCase();

/**
 * Swatches for colour `prop` of `scope`; with `custom`, the colour picker after them, showing the
 * colour in use when it is none of the swatches. `shown` is how a colour is drawn (a fill's dark
 * tone on a dark desk), which the swatches show.
 */
export function colorRow<P extends Prop>(
  scope: PropScope,
  prop: P,
  id: string,
  label: string,
  colors: readonly (string | null)[],
  custom = false,
  shown: ShownFill = (color) => color,
): PanelRow {
  const { t } = scope;
  const current = scope.value(prop) as string | null | undefined;
  const set = (color: string | null) => scope.set(prop, color as PropValues[P]);
  const entries: RowEntry[] = colors.map((color) =>
    button(
      `${id}-${color ?? 'none'}`,
      colorName(t, color),
      { color: shown(color) },
      () => set(color),
      {
        pressed: current !== undefined && same(color, current),
      },
    ),
  );
  if (custom) {
    const own =
      typeof current === 'string' && HEX.test(current) && !colors.some((c) => same(c, current));
    const picker: BarPicker = {
      kind: 'picker',
      id: `${id}-custom`,
      label: t('strip.custom'),
      value: own ? current.toLowerCase() : PICKER_DEFAULT,
      pressed: own,
      pick: (color) => set(color),
    };
    entries.push(picker);
  }
  return { id, label, entries };
}
