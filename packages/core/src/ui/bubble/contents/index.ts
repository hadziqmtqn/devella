// Which bubble a selection gets (spec, "Bubble menu, strip alat, dan panel"): the settings of its
// kind of block when every selected element is of one kind, align and group for several, then
// the red delete button (unless all are locked) and ⋯ for the full panel. Pure: builds data.

import type { AlignEdge } from '../../../arrange/align';
import type { Element } from '../../../model';
import { isLine } from '../../../model/geometry';
import type { Frozen } from '../../../store';
import type { BubbleIconName } from '../icons';
import { type BarEntry, joinGroups } from '../model';
import { lineGroups, shapeGroups, tableGroups, todoGroups } from './blocks';
import { action, type BubbleContext, choiceChip } from './chips';
import { imageGroups } from './image';
import { strokeGroups, tapeGroups } from './ink';
import { textGroups } from './text';

export type { BubbleContext } from './chips';

/** The kinds of element the bubble tells apart. */
export type BubbleKind =
  | 'text'
  | 'note'
  | 'shape'
  | 'line'
  | 'todo'
  | 'table'
  | 'stroke'
  | 'highlight'
  | 'tape'
  | 'image'
  | 'sticker';

export function bubbleKind(el: Frozen<Element>): BubbleKind {
  if (el.type === 'shape') return isLine(el) ? 'line' : 'shape';
  return el.type;
}

/** The kind every one of `elements` is, or null when they differ (or there are none). */
export function sharedKind(elements: readonly Frozen<Element>[]): BubbleKind | null {
  const first = elements[0];
  if (!first) return null;
  const kind = bubbleKind(first);
  return elements.every((el) => bubbleKind(el) === kind) ? kind : null;
}

const EDGES: readonly AlignEdge[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];
const ALIGN_ICONS: Readonly<Record<AlignEdge, BubbleIconName>> = {
  left: 'align-left',
  center: 'align-center',
  right: 'align-right',
  top: 'align-top',
  middle: 'align-middle',
  bottom: 'align-bottom',
};

// The settings of one kind of block. Stickers have none yet.
function kindGroups(context: BubbleContext, kind: BubbleKind): BarEntry[][] {
  const els = context.elements as never[];
  switch (kind) {
    case 'text':
    case 'note':
      return textGroups(context, els);
    case 'shape':
      return shapeGroups(context, els);
    case 'line':
      return lineGroups(context, els);
    case 'todo':
      return todoGroups(context, els);
    case 'table':
      return tableGroups(context, els);
    case 'stroke':
    case 'highlight':
      return strokeGroups(context, els);
    case 'tape':
      return tapeGroups(context, els);
    case 'image':
      return imageGroups(context, els);
    default:
      return [];
  }
}

// Align and group, for more than one element.
function multiGroup(context: BubbleContext): BarEntry[] {
  const { editor, t, elements, ids } = context;
  if (elements.length < 2) return [];
  const align = {
    ...choiceChip(
      'align',
      t('menu.align'),
      EDGES.map((edge) => ({
        value: edge,
        label: t(`menu.align.${edge}`),
        face: { icon: ALIGN_ICONS[edge] },
      })),
      undefined,
      (edge) => editor.alignElements(edge, ids),
    ),
    face: { icon: 'align-left' as const },
  };
  const group = elements[0]?.groupId;
  const grouped = group !== undefined && elements.every((el) => el.groupId === group);
  const toggle = grouped
    ? action('ungroup', t('menu.ungroup'), { icon: 'ungroup' }, () => editor.ungroupElements(ids))
    : action('group', t('menu.group'), { icon: 'group' }, () => editor.groupElements(ids));
  return [align, toggle];
}

/** The bubble's entries for the selection in `context`; `more` opens the full settings panel. */
export function bubbleEntries(context: BubbleContext, more: () => void): BarEntry[] {
  const { editor, t, elements, ids } = context;
  const kind = sharedKind(elements);
  // Delete and ⋯ each stand apart (the prototype's), so delete isn't hit by accident.
  const remove: BarEntry[] = [];
  if (elements.some((el) => !el.locked)) {
    remove.push({
      kind: 'button',
      id: 'delete',
      label: t('menu.delete'),
      face: { icon: 'trash' },
      danger: true,
      run: () => editor.deleteElements(ids),
    });
  }
  const others = [
    multiGroup(context),
    remove,
    [action('more', t('bubble.more'), { icon: 'more' }, more)],
  ];
  return joinGroups([...(kind ? kindGroups(context, kind) : []), ...others]);
}
