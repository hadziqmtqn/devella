// A colour row of the panel (the prototype's `colorSection`): one line of swatches in the order
// of order.ts with a Show all colors arrow at its end; unfolded, every colour and a footer with
// "+" (save a favourite from the colour picker), and Edit / Done to remove favourites. Applying a
// hex colour that is not one of the row's presets puts it first in the row's recent colours; a
// preset keeps its place. Pure: builds data.

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import { colorName } from '../../bubble/contents/chips';
import type { BarButton } from '../../bubble/model';
import type { PanelRow } from '../model';
import type { PaletteMemory } from './memory';
import { paletteOrder, type Swatch } from './order';

/** What colour rows need beyond the row itself. */
export interface PaletteContext {
  readonly editor: Editor;
  readonly t: Translate;
  readonly memory: PaletteMemory;
  /** Shows a short message ("Saved to favorites"). */
  notify(text: string): void;
  /** Something the panel shows but the document does not hold changed: draw it again. */
  changed(): void;
}

export interface PaletteSpec {
  id: string;
  label: string;
  /** The row's own colours, its fixed ones (null, `auto`) first. */
  colors: readonly Swatch[];
  /** The colour in use; undefined when the targets differ. */
  current: Swatch | undefined;
  apply(color: Swatch): void;
  /** How a colour is drawn (a fill's dark tone on a dark desk). */
  shown?: (color: Swatch) => Swatch;
  /** A swatch's name, when it is not the usual one (Original colours). */
  name?: (color: Swatch) => string | undefined;
}

/** What the colour picker starts at when the colour in use is not a hex (the prototype's). */
const PICKER_START = '#9b7bff';
const HEX = /^#[0-9a-f]{6}$/i;
const same = (a: Swatch | undefined, b: Swatch | undefined) =>
  a !== undefined && b !== undefined && (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

export function paletteRow(context: PaletteContext, spec: PaletteSpec): PanelRow {
  const { editor, t, memory, notify, changed } = context;
  const { id, colors, current } = spec;
  const shown = spec.shown ?? ((color: Swatch) => color);
  const fixedCount = colors.findIndex((c) => c !== null && c !== 'auto');
  const fixed = colors.slice(0, fixedCount < 0 ? colors.length : fixedCount);
  const presets = colors.slice(fixed.length);
  const favorites = editor.getFavoriteColors();
  const open = memory.isOpen(id);
  const order = paletteOrder({
    fixed,
    presets,
    current,
    recents: memory.recents(id, presets),
    favorites,
    open,
  });
  const apply = (color: Swatch) => {
    memory.used(id, color, presets);
    spec.apply(color);
  };
  const favoriteIds = new Map<string, string>();
  const removeLabels = new Map<string, string>();
  const entries: BarButton[] = order.swatches.map((color) => {
    const entryId = `${id}-${color ?? 'none'}`;
    const label = spec.name?.(color) ?? colorName(t, color);
    if (color !== null && favorites.includes(color)) {
      favoriteIds.set(entryId, color);
      removeLabels.set(entryId, t('favorites.remove', { color: label }));
    }
    return {
      kind: 'button',
      id: entryId,
      label,
      face: { color: shown(color) },
      pressed: same(color, current),
      run: () => apply(color),
    };
  });
  const editing = open && favorites.length > 0 && memory.isEditing(id);
  return {
    id,
    label: spec.label,
    entries,
    palette: {
      open,
      more: order.more,
      toggle: () => {
        memory.toggle(id);
        changed();
      },
      favorites: favoriteIds,
      editing,
      setEditing: (on) => {
        memory.setEditing(id, on);
        changed();
      },
      value:
        typeof current === 'string' && HEX.test(current) ? current.toLowerCase() : PICKER_START,
      save: (color) => {
        const { added, color: saved } = editor.addFavoriteColor(color);
        if (!saved) return;
        memory.setEditing(id, false);
        apply(saved);
        notify(t(added ? 'favorites.saved' : 'favorites.already'));
      },
      remove: (color) => {
        editor.removeFavoriteColor(color);
      },
      labels: {
        more: t('panel.colors.more'),
        fewer: t('panel.colors.fewer'),
        title: t('favorites.title'),
        add: t('favorites.add'),
        edit: t('favorites.edit'),
        done: t('favorites.done'),
        remove: removeLabels,
      },
    },
  };
}
