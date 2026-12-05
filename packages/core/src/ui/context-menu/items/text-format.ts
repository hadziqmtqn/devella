// The rich text items of the text box and sticky note menu: List, Format (bold, underline) and
// Highlight. With the blocks only selected they format all of their text, one undo step, through
// the editor's format commands; ticks show the format all the text shares.

import type { Element } from '../../../model';
import {
  type ListStyle,
  type TextFormat,
  type TextFormatState,
  toggledFormat,
} from '../../../richtext/format';
import { HIGHLIGHTS } from '../../../richtext/highlights';
import type { Shortcut } from '../../../shortcuts/editing';
import { TEXT_SHORTCUTS } from '../../../shortcuts/text';
import type { Frozen } from '../../../store';
import { type MenuContext, type MenuEntry, type MenuItem, SEPARATOR } from '../model';
import { choices } from './common';

type HighlightName = keyof typeof HIGHLIGHTS;

const LISTS: readonly ListStyle[] = ['none', 'bullet', 'number', 'check'];
const LIST_SHORTCUTS: Partial<Record<ListStyle, Shortcut>> = {
  bullet: TEXT_SHORTCUTS.bulleted,
  number: TEXT_SHORTCUTS.numbered,
};
const HIGHLIGHT_NAMES = Object.keys(HIGHLIGHTS) as HighlightName[];

/** List, Format and Highlight for `blocks` (text boxes and sticky notes). */
export function textFormatItems(
  context: MenuContext,
  blocks: readonly Frozen<Element>[],
): MenuItem[] {
  const { editor } = context;
  const ids = blocks.map((el) => el.id);
  const state = editor.getTextFormat(ids);
  const disabled = blocks.every((el) => el.locked);
  const apply: Apply = (format) => {
    editor.formatText(format, ids);
  };
  return [
    listItem(context, state, disabled, apply),
    formatItem(context, state, disabled, apply),
    highlightItem(context, state, disabled, apply),
  ];
}

type Apply = (format: TextFormat) => void;

function listItem(
  context: MenuContext,
  state: TextFormatState | null,
  disabled: boolean,
  apply: Apply,
): MenuItem {
  const { t } = context;
  const submenu = choices<ListStyle>(
    'list',
    LISTS.map((list) => ({ value: list, label: t(`menu.list.${list}`) })),
    state?.list ?? undefined,
    (list) => apply({ list }),
  ).map((item, i) => {
    const shortcut = LIST_SHORTCUTS[LISTS[i] as ListStyle];
    return shortcut ? { ...item, shortcut } : item;
  });
  return { id: 'list', label: t('menu.list'), disabled, submenu };
}

function formatItem(
  context: MenuContext,
  state: TextFormatState | null,
  disabled: boolean,
  apply: Apply,
): MenuItem {
  const { t } = context;
  const mark = (toggle: 'bold' | 'underline'): MenuItem => ({
    id: `format-${toggle}`,
    label: t(`menu.format.${toggle}`),
    check: 'checkbox',
    checked: state?.[toggle] === true,
    shortcut: TEXT_SHORTCUTS[toggle],
    run: () => {
      if (state) apply(toggledFormat(toggle, state));
    },
  });
  return {
    id: 'format',
    label: t('menu.format'),
    disabled,
    submenu: [mark('bold'), mark('underline')],
  };
}

function highlightItem(
  context: MenuContext,
  state: TextFormatState | null,
  disabled: boolean,
  apply: Apply,
): MenuItem {
  const { t } = context;
  const current = state?.highlight;
  const colours = choices<HighlightName>(
    'highlight',
    HIGHLIGHT_NAMES.map((name) => ({
      value: name,
      label: t(`menu.highlight.${name}`),
      swatch: HIGHLIGHTS[name],
    })),
    HIGHLIGHT_NAMES.find((name) => HIGHLIGHTS[name] === current),
    (name) => apply({ highlight: HIGHLIGHTS[name] }),
  );
  const none: MenuItem = {
    id: 'highlight-none',
    label: t('menu.highlight.none'),
    check: 'radio',
    checked: current === null,
    run: () => apply({ highlight: null }),
  };
  const submenu: MenuEntry[] = [...colours, SEPARATOR, none];
  return { id: 'highlight', label: t('menu.highlight'), disabled, submenu };
}
