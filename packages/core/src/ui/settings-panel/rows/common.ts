// Building blocks of the panel's rows: a segmented row of choices, a colour row (palette/), and a
// button. Pure: builds data.

import type { BarButton, Face } from '../../bubble/model';
import type { ShownFill } from '../../props/fill-shown';
import type { Prop, PropScope, PropValues } from '../../props/scope';
import type { PanelRow } from '../model';
import { type PaletteContext, paletteRow } from '../palette/row';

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
  extra: Partial<Pick<BarButton, 'pressed' | 'danger' | 'disabled'>> = {},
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

/**
 * The palette row (palette/row.ts) for colour `prop` of `scope`. `shown` is how a colour is drawn
 * (a fill's dark tone on a dark desk), which the swatches show.
 */
export function colorRow<P extends Prop>(
  scope: PropScope,
  palette: PaletteContext,
  prop: P,
  id: string,
  label: string,
  colors: readonly (string | null)[],
  shown?: ShownFill,
): PanelRow {
  return paletteRow(palette, {
    id,
    label,
    colors,
    current: scope.value(prop) as string | null | undefined,
    apply: (color) => scope.set(prop, color as PropValues[P]),
    ...(shown ? { shown } : {}),
  });
}
