// Helpers the item lists share: the selected ids, a group of choices, the value all share.

import type { ContextMenuEvent } from '../../../context/target';
import type { MenuItem } from '../model';

/** The ids a selection menu acts on; empty for a page or the canvas. */
export function targetIds(event: ContextMenuEvent): readonly string[] {
  return event.target.kind === 'selection' ? event.target.ids : [];
}

export interface Choice<T> {
  value: T;
  label: string;
  swatch?: string;
}

/** One radio item per choice; the one equal to `current` is ticked. */
export function choices<T>(
  id: string,
  options: readonly Choice<T>[],
  current: T | undefined,
  apply: (value: T) => void,
): MenuItem[] {
  return options.map((option) => ({
    id: `${id}-${String(option.value)}`,
    label: option.label,
    check: 'radio' as const,
    checked: current !== undefined && option.value === current,
    ...(option.swatch ? { swatch: option.swatch } : {}),
    run: () => apply(option.value),
  }));
}

/** The value every one of `values` has, or undefined when they differ (or there are none). */
export function shared<T>(values: readonly T[]): T | undefined {
  const first = values[0];
  return values.every((v) => v === first) ? first : undefined;
}
