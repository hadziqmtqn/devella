// What the Keyboard shortcuts dialog lists (the prototype's KEY_GROUPS), built from the editor's
// own shortcut registries (shortcuts/), so it never lists a key the editor does not have: the
// tool keys, the editing and navigation shortcuts, the text format shortcuts, and the canvas
// keys and gestures the input layer handles. Keys are written the platform's way. Pure.

import type { Translate } from '../../i18n';
import { EDIT_SHORTCUTS, type EditAction } from '../../shortcuts/editing';
import { NAV_SHORTCUTS, type NavAction } from '../../shortcuts/navigation';
import { TEXT_SHORTCUTS, type TextAction } from '../../shortcuts/text';
import { TOOL_SHORTCUTS } from '../../shortcuts/tools';
import { formatShortcut } from '../context-menu/shortcuts';

export interface ShortcutRow {
  keys: string;
  label: string;
}

export interface ShortcutGroup {
  title: string;
  rows: ShortcutRow[];
}

// The Insert items' tools are labelled as the Insert menu names them.
const INSERT_TOOLS = new Set(['todo', 'table', 'image', 'washi']);

const EDIT_ROWS: readonly EditAction[] = [
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'duplicate',
  'delete',
  'group',
  'ungroup',
  'copyStyle',
  'pasteStyle',
  'edit',
];
const NAV_ROWS: readonly NavAction[] = ['find', 'settings', 'export'];
const TEXT_ROWS: readonly TextAction[] = ['bold', 'underline', 'link', 'bulleted', 'numbered'];
// Keys the input layer reads itself, by their label key; the key text is UI text too.
const CANVAS_ROWS = ['pan', 'zoom', 'nudge', 'connect', 'escape', 'menu'] as const;

/** The groups the dialog shows, in order. */
export function shortcutGroups(t: Translate, mac: boolean): ShortcutGroup[] {
  const tools = Object.entries(TOOL_SHORTCUTS).map(([key, tool]) => ({
    keys: key.toUpperCase(),
    label: t(INSERT_TOOLS.has(tool) ? `toolbar.insert.${tool}` : `toolbar.tool.${tool}`),
  }));
  const format = (shortcut: Parameters<typeof formatShortcut>[0]) =>
    formatShortcut(shortcut, mac, t);
  const platform = mac ? 'mac' : 'other';
  return [
    { title: t('shortcuts.group.tools'), rows: tools },
    {
      title: t('shortcuts.group.editing'),
      rows: EDIT_ROWS.map((action) => ({
        keys: format(EDIT_SHORTCUTS[action]),
        label: t(`shortcuts.edit.${action}`),
      })),
    },
    {
      title: t('shortcuts.group.canvas'),
      rows: [
        ...CANVAS_ROWS.map((row) => ({
          keys: t(`shortcuts.canvasKeys.${row}.${platform}`),
          label: t(`shortcuts.canvas.${row}`),
        })),
        ...NAV_ROWS.map((action) => ({
          keys: format(NAV_SHORTCUTS[action]),
          label: t(`shortcuts.nav.${action}`),
        })),
      ],
    },
    {
      title: t('shortcuts.group.writing'),
      rows: TEXT_ROWS.map((action) => ({
        keys: format(TEXT_SHORTCUTS[action]),
        label: t(`shortcuts.text.${action}`),
      })),
    },
  ];
}
