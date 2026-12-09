// The panel's rows for writing, the prototype's: Attached with (sticky notes), Handwriting font,
// Text size, Handwriting feel, Alignment, Format (bold, underline, link), List (as icons), Check
// style. Pure.

import type { Element } from '../../../model';
import type { ListStyle } from '../../../richtext/format';
import { pageLinkSuggestions } from '../../../richtext/links';
import { TEXT_SHORTCUTS } from '../../../shortcuts/text';
import type { Frozen } from '../../../store';
import { type BubbleContext, fontNames, fontSizeChip } from '../../bubble/contents/chips';
import type { BarField, Face } from '../../bubble/model';
import type { Shortcut } from '../../context-menu/model';
import { formatShortcut } from '../../context-menu/shortcuts';
import type { PropScope } from '../../props/scope';
import { type PanelRow, sizeRow } from '../model';
import { button, choiceRow, propRow } from './common';

/** What text rows need besides the scope. */
export interface TextExtras {
  /** Shortcuts are written the Mac way. */
  readonly mac: boolean;
  /** Opens the link box for the selection (the bubble's); without it the row has a field. */
  readonly openLink?: () => void;
}

const writes = (scope: PropScope) =>
  ['text', 'note', 'box', 'todo', 'table'].some((k) => scope.has(k as never));

/** Tape or a pin at the top of sticky notes. */
export function attachedRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('note')) return null;
  const pinned =
    scope.kind === 'selection'
      ? scope.elements.some((el) => el.type === 'note' && el.pinned === true)
      : scope.value('pinned') === true;
  return choiceRow(
    'attached',
    t('panel.attached'),
    [
      {
        value: false,
        label: t('panel.attached.tapeTip'),
        face: { text: t('panel.attached.tape') },
      },
      { value: true, label: t('panel.attached.pinTip'), face: { text: t('panel.attached.pin') } },
    ],
    pinned,
    (value) => scope.set('pinned', value),
  );
}

// The chip builders want a bubble context; they only use its translator.
const chips = (scope: PropScope): BubbleContext => ({
  editor: scope.editor,
  t: scope.t,
  ids: scope.ids,
  elements: scope.elements,
});

/**
 * Handwriting font (one segmented row of "Aa", each in its font, named by the font), Text size,
 * Handwriting feel and Alignment.
 */
export function writingRows(scope: PropScope): PanelRow[] {
  const { t, has } = scope;
  if (!writes(scope)) return [];
  const fonts = fontNames().map((name) => ({
    value: name,
    label: name,
    face: { text: t('panel.fontSample'), font: name },
  }));
  const rows: PanelRow[] = [
    propRow(scope, 'font', 'font', t('bubble.font'), fonts),
    sizeRow(
      fontSizeChip(chips(scope), scope.value('fontSize'), (size, gesture) =>
        scope.set('fontSize', size, gesture),
      ),
    ),
    propRow(scope, 'natural', 'handwriting', t('menu.handwriting'), [
      {
        value: false,
        label: t('panel.handwriting.uniformTip'),
        face: { text: t('menu.handwriting.uniform') },
      },
      {
        value: true,
        label: t('panel.handwriting.naturalTip'),
        face: { text: t('menu.handwriting.natural') },
      },
    ]),
  ];
  if (has('text') || has('note') || has('box') || has('table')) {
    const options = (['left', 'center', 'right'] as const).map((align) => ({
      value: align,
      label: t(`panel.textAlign.${align}`),
      face: { icon: `text-${align}` as const },
    }));
    rows.push(propRow(scope, 'align', 'align-text', t('panel.alignment'), options));
  }
  return rows;
}

const rich = (scope: PropScope) =>
  scope.elements.filter((el) => el.type === 'text' || el.type === 'note').map((el) => el.id);

/** Bold, underline and link, for selected text boxes and notes. */
export function formatRow(scope: PropScope, extras: TextExtras): PanelRow | null {
  const { editor, t } = scope;
  const ids = rich(scope);
  if (scope.kind !== 'selection' || ids.length === 0) return null;
  const format = editor.getTextFormat(ids);
  const tip = (label: string, shortcut: Shortcut) =>
    t('format.withShortcut', { label, shortcut: formatShortcut(shortcut, extras.mac, t) });
  const link = extras.openLink;
  const linkEntry = link
    ? button('link', tip(t('bubble.link'), TEXT_SHORTCUTS.link), { icon: 'link' }, link, {
        pressed: Boolean(format?.link),
      })
    : linkField(scope, ids, format?.link ?? null);
  return {
    id: 'format',
    label: t('panel.format'),
    segmented: true,
    entries: [
      button(
        'bold',
        tip(t('bubble.bold'), TEXT_SHORTCUTS.bold),
        { icon: 'bold' },
        () => editor.formatText({ bold: !format?.bold }, ids),
        { pressed: format?.bold === true },
      ),
      button(
        'underline',
        tip(t('bubble.underline'), TEXT_SHORTCUTS.underline),
        { icon: 'underline' },
        () => editor.formatText({ underline: !format?.underline }, ids),
        { pressed: format?.underline === true },
      ),
      linkEntry,
    ],
  };
}

// Without the bubble to open the link box in, the address is typed in the panel.
function linkField(scope: PropScope, ids: string[], current: string | null): BarField {
  const { editor, t } = scope;
  return {
    kind: 'field',
    id: 'link',
    label: t('bubble.link'),
    face: { icon: 'link' },
    pressed: Boolean(current),
    value: current ?? '',
    placeholder: t('bubble.linkPlaceholder'),
    apply: (value) => editor.formatText({ link: value.trim() === '' ? null : value.trim() }, ids),
    suggest: (value) => pageLinkSuggestions(editor.getDocument(), value),
  };
}

const LIST_FACES: Readonly<Record<Exclude<ListStyle, 'none'>, Face>> = {
  bullet: { icon: 'list-bullet' },
  number: { icon: 'list-number' },
  check: { icon: 'list-check' },
};
const LIST_KEYS: Partial<Record<ListStyle, Shortcut>> = {
  bullet: TEXT_SHORTCUTS.bulleted,
  number: TEXT_SHORTCUTS.numbered,
};

/** No list, bulleted, numbered or checklist, as icons, for selected text boxes and notes. */
export function listRow(scope: PropScope, extras: TextExtras): PanelRow | null {
  const { t } = scope;
  if (scope.kind !== 'selection' || rich(scope).length === 0) return null;
  const options = (['none', 'bullet', 'number', 'check'] as const).map((list) => {
    const label = t(`bubble.list.${list}`);
    const key = LIST_KEYS[list];
    return {
      value: list,
      label: key
        ? t('format.withShortcut', { label, shortcut: formatShortcut(key, extras.mac, t) })
        : label,
      face: list === 'none' ? { text: t('menu.list.none') } : LIST_FACES[list],
    };
  });
  return propRow(scope, 'list', 'list', t('bubble.list'), options);
}

const CHECKLIST = /^[☐☑]/m;

function hasChecklist(el: Frozen<Element>): boolean {
  return (el.type === 'text' || el.type === 'note') && CHECKLIST.test(el.text);
}

/** Round or square checks: to-do lists, and text boxes or notes with a checklist. */
export function checkStyleRow(scope: PropScope): PanelRow | null {
  const { t } = scope;
  if (!scope.has('todo') && !scope.elements.some(hasChecklist)) return null;
  const options = (['bullet', 'box'] as const).map((style) => ({
    value: style,
    label: t(`panel.checkStyle.${style}Tip`),
    face: {
      icon: style === 'bullet' ? ('check-round' as const) : ('check-square' as const),
      text: t(`menu.checkStyle.${style}`),
    },
  }));
  return propRow(scope, 'checkStyle', 'check-style', t('menu.checkStyle'), options);
}
