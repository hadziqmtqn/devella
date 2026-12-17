// What the Keyboard shortcuts dialog lists (the prototype's KEY_GROUPS), built from the editor's
// own shortcut registries (shortcuts/), so it never lists a key the editor does not have: the
// tool keys, the editing, zoom and navigation shortcuts, the text format shortcuts, and the canvas
// keys and gestures the input layer handles. Keys are written the platform's way, spaced as the
// prototype's list writes them ("⌘ + ⇧ + Z", "Ctrl + Shift + Z"). Pure.

import type { Translate } from '../../i18n';
import type { Shortcut } from '../../shortcuts/editing';
import { EDIT_SHORTCUTS, type EditAction } from '../../shortcuts/editing';
import { NAV_SHORTCUTS, type NavAction } from '../../shortcuts/navigation';
import { TEXT_SHORTCUTS, type TextAction } from '../../shortcuts/text';
import { TOOL_SHORTCUTS } from '../../shortcuts/tools';
import { VIEW_SHORTCUTS, type ViewAction } from '../../shortcuts/view';

export interface ShortcutRow {
  keys: string;
  label: string;
  /**
   * The keys in words for searching, whatever the platform: a Mac user can type "cmd" or
   * "ctrl", "shift" or "option" and find ⌘, ⇧ or ⌥ rows.
   */
  words: string;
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
const VIEW_ROWS: readonly ViewAction[] = ['zoomIn', 'zoomOut', 'zoomReset'];
const TEXT_ROWS: readonly TextAction[] = ['bold', 'underline', 'link', 'bulleted', 'numbered'];
// Keys the input layer reads itself, by their label key; the key text is UI text too.
const CANVAS_ROWS = ['pan', 'zoom', 'nudge', 'tableMove', 'connect', 'escape', 'menu'] as const;

/** `shortcut` as the list writes it: "⌘ + ⇧ + Z" on a Mac, "Ctrl + Shift + Z" elsewhere. */
export function listKeys(shortcut: Shortcut, mac: boolean, t: Translate): string {
  const parts: string[] = [];
  if (shortcut.mod) parts.push(mac ? '⌘' : t('key.ctrl'));
  if (shortcut.alt) parts.push(mac ? '⌥' : t('key.alt'));
  if (shortcut.shift) parts.push(mac ? '⇧' : t('key.shift'));
  if (shortcut.key === 'Delete') parts.push(t('key.delete'));
  else if (shortcut.key === 'Enter') parts.push(t('key.enter'));
  else parts.push(shortcut.key.toUpperCase());
  return parts.join(' + ');
}

// The modifier names a search can use on any platform.
function modifierWords(shortcut: Shortcut): string {
  return [
    shortcut.mod ? 'ctrl cmd command' : '',
    shortcut.alt ? 'alt option' : '',
    shortcut.shift ? 'shift' : '',
  ].join(' ');
}

/**
 * The groups the Keyboard shortcuts dialog shows, in order: tools, editing, canvas, writing.
 * `t` labels the rows (for example `createTranslator()`); `mac` writes keys as ⌘ ⌥ ⇧ instead of
 * Ctrl, Alt, Shift. Pure, so documentation can be generated from it in Node.
 */
export function shortcutGroups(t: Translate, mac: boolean): ShortcutGroup[] {
  const tools = Object.entries(TOOL_SHORTCUTS).map(([key, tool]) => ({
    keys: key.toUpperCase(),
    label: t(INSERT_TOOLS.has(tool) ? `toolbar.insert.${tool}` : `toolbar.tool.${tool}`),
    words: key,
  }));
  const keyed = (shortcut: Shortcut, label: string): ShortcutRow => ({
    keys: listKeys(shortcut, mac, t),
    label,
    words: `${listKeys(shortcut, false, t)} ${modifierWords(shortcut)}`,
  });
  return [
    { title: t('shortcuts.group.tools'), rows: tools },
    {
      title: t('shortcuts.group.editing'),
      rows: EDIT_ROWS.map((action) => keyed(EDIT_SHORTCUTS[action], t(`shortcuts.edit.${action}`))),
    },
    {
      title: t('shortcuts.group.canvas'),
      rows: [
        ...CANVAS_ROWS.map((row) => {
          const other = t(`shortcuts.canvasKeys.${row}.other`);
          const apple = t(`shortcuts.canvasKeys.${row}.mac`);
          return {
            keys: mac ? apple : other,
            label: t(`shortcuts.canvas.${row}`),
            words: `${other} ${apple}${apple.includes('⌘') ? ' cmd command' : ''}`,
          };
        }),
        ...VIEW_ROWS.map((action) => keyed(VIEW_SHORTCUTS[action], t(`shortcuts.nav.${action}`))),
        ...NAV_ROWS.map((action) => keyed(NAV_SHORTCUTS[action], t(`shortcuts.nav.${action}`))),
      ],
    },
    {
      title: t('shortcuts.group.writing'),
      rows: TEXT_ROWS.map((action) => keyed(TEXT_SHORTCUTS[action], t(`shortcuts.text.${action}`))),
    },
  ];
}
