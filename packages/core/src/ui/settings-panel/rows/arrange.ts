// The panel's arranging rows, the prototype's: Align blocks (several), or Align on the page (one
// block or group on a page), Distribute (three or more), Group blocks (two or more), and the
// footer: Bring to front, Send to back, Duplicate, Delete. Pure.

import type { AlignEdge } from '../../../arrange/align';
import { EDIT_SHORTCUTS } from '../../../shortcuts/editing';
import { formatShortcut } from '../../context-menu/shortcuts';
import type { PropScope } from '../../props/scope';
import type { PanelRow } from '../model';
import { button } from './common';

const EDGES: readonly AlignEdge[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];

// The units the selection moves as: a group is one.
function units(scope: PropScope): number {
  const groups = new Set<string>();
  let loose = 0;
  for (const el of scope.elements) {
    if (el.groupId === undefined) loose += 1;
    else groups.add(el.groupId);
  }
  return loose + groups.size;
}

/** Align, Distribute and Group for the selection. */
export function arrangeRows(scope: PropScope, mac: boolean): PanelRow[] {
  const { editor, t, ids, elements } = scope;
  if (scope.kind !== 'selection') return [];
  const count = units(scope);
  const onPage = elements.some((el) => el.parentId !== null);
  const rows: PanelRow[] = [];
  if (count > 1 || onPage) {
    const align = (edges: readonly AlignEdge[]) =>
      edges.map((edge) =>
        button(`align-${edge}`, t(`panel.align.${edge}`), { icon: `align-${edge}` }, () =>
          editor.alignElements(edge, ids),
        ),
      );
    rows.push(
      {
        id: 'align',
        label: t(count > 1 ? 'panel.alignBlocks' : 'panel.alignPage'),
        segmented: true,
        entries: align(EDGES.slice(0, 3)),
      },
      { id: 'align-y', segmented: true, continues: true, entries: align(EDGES.slice(3)) },
    );
  }
  if (count > 2) {
    rows.push({
      id: 'distribute',
      label: t('menu.distribute'),
      segmented: true,
      entries: (['horizontal', 'vertical'] as const).map((axis) =>
        button(
          `distribute-${axis}`,
          t(`panel.distributeTip.${axis}`),
          {
            icon: axis === 'horizontal' ? 'distribute-h' : 'distribute-v',
            text: t(`menu.distribute.${axis}`),
          },
          () => editor.distributeElements(axis, ids),
        ),
      ),
    });
  }
  if (elements.length > 1) {
    const group = elements[0]?.groupId;
    const grouped = group !== undefined && elements.every((el) => el.groupId === group);
    const tip = (label: string, key: 'group' | 'ungroup') =>
      t('format.withShortcut', { label, shortcut: formatShortcut(EDIT_SHORTCUTS[key], mac, t) });
    rows.push({
      id: 'group',
      label: t('panel.groupBlocks'),
      segmented: true,
      entries: [
        grouped
          ? button(
              'ungroup',
              tip(t('menu.ungroup'), 'ungroup'),
              {
                icon: 'ungroup',
                text: t('menu.ungroup'),
              },
              () => editor.ungroupElements(ids),
            )
          : button(
              'group',
              tip(t('panel.groupTip'), 'group'),
              {
                icon: 'group',
                text: t('menu.group'),
              },
              () => editor.groupElements(ids),
            ),
      ],
    });
  }
  return rows;
}

/** Bring to front, Send to back, Duplicate and the red Delete. */
export function footerRow(scope: PropScope, mac: boolean): PanelRow | null {
  const { editor, t, ids, elements } = scope;
  if (scope.kind !== 'selection') return null;
  const tip = (label: string, key: 'duplicate' | 'delete') =>
    t('format.withShortcut', { label, shortcut: formatShortcut(EDIT_SHORTCUTS[key], mac, t) });
  const entries = [
    button('front', t('menu.arrange.front'), { icon: 'front' }, () =>
      editor.arrangeElements('front', ids),
    ),
    button('back', t('menu.arrange.back'), { icon: 'back' }, () =>
      editor.arrangeElements('back', ids),
    ),
    button('duplicate', tip(t('menu.duplicate'), 'duplicate'), { icon: 'duplicate' }, () =>
      editor.duplicateElements(ids),
    ),
  ];
  if (elements.some((el) => !el.locked)) {
    entries.push(
      button(
        'delete',
        tip(t('menu.delete'), 'delete'),
        { icon: 'trash' },
        () => editor.deleteElements(ids),
        { danger: true },
      ),
    );
  }
  return { id: 'footer', segmented: true, entries };
}
