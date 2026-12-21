// What the toolbar holds, from the spec (Antarmuka editor) plus the hand tool for panning on touch
// screens (#226): Select, Lasso, Hand │ Text, Note, Pen▾ (pen,
// eraser), Highlighter │ Shape▾ (rectangle, ellipse, diamond, line, arrow) │ Insert+ (to-do,
// table, image, stickers, washi tape) │ Undo, Redo. At the "grouped" size the highlighter joins
// the pen's button. Pure data: the DOM is built in toolbar.ts.

import { keyForTool } from '../../shortcuts/tools';
import type { IconName } from './icons';

/** Tools the toolbar can pick, including those later milestones add. */
export type ToolbarTool =
  | 'select'
  | 'lasso'
  | 'hand'
  | 'text'
  | 'note'
  | 'pen'
  | 'eraser'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow';

/** One tool: its label key in en.json, icon and shortcut. */
export interface ToolSpec {
  tool: ToolbarTool;
  label: string;
  icon: IconName;
  /** The single key that picks it (shortcuts/tools.ts), shown in its tooltip. */
  key?: string;
}

/** A button that picks one tool. */
export interface ToolSlot {
  kind: 'tool';
  id: string;
  tool: ToolSpec;
  /** Hidden at the "grouped" size, where a group holds it. */
  folds?: boolean;
}

/** A button showing the group's last tool, with ▾ for a menu of the others. */
export interface GroupSlot {
  kind: 'group';
  id: string;
  label: string;
  tools: readonly ToolSpec[];
  /** Shown only at the "grouped" size, instead of `replaces`. */
  grouped?: boolean;
  /** Group shown at other sizes, hidden while this one is. */
  replaces?: string;
}

/** Insert+: blocks placed less often. */
export interface InsertSlot {
  kind: 'insert';
  id: 'insert';
  label: string;
  items: readonly InsertItem[];
}

/** Undo and Redo (history.ts). */
export interface HistorySlot {
  kind: 'history';
  id: 'history';
}

export type Slot = ToolSlot | GroupSlot | InsertSlot | HistorySlot | 'separator';

/** One Insert menu item: a tool to pick. Tools this build does not have yet are disabled. */
export interface InsertItem {
  id: 'todo' | 'table' | 'image' | 'sticker' | 'library' | 'washi';
  label: string;
  icon: IconName;
  /** Its key (shortcuts/tools.ts): picks it from the canvas, and in the open menu. */
  key?: string;
}

const spec = (tool: ToolbarTool, icon: IconName = tool): ToolSpec => ({
  tool,
  label: `toolbar.tool.${tool}`,
  icon,
  key: keyForTool(tool),
});

const PEN = spec('pen');
const ERASER = spec('eraser');
const HIGHLIGHTER = spec('highlighter');

/** The toolbar, left to right. */
export const SLOTS: readonly Slot[] = [
  { kind: 'tool', id: 'select', tool: spec('select') },
  { kind: 'tool', id: 'lasso', tool: spec('lasso') },
  { kind: 'tool', id: 'hand', tool: spec('hand') },
  'separator',
  { kind: 'tool', id: 'text', tool: spec('text') },
  { kind: 'tool', id: 'note', tool: spec('note') },
  { kind: 'group', id: 'pen', label: 'toolbar.group.pen', tools: [PEN, ERASER] },
  {
    kind: 'group',
    id: 'ink',
    label: 'toolbar.group.ink',
    tools: [PEN, HIGHLIGHTER, ERASER],
    grouped: true,
    replaces: 'pen',
  },
  { kind: 'tool', id: 'highlighter', tool: HIGHLIGHTER, folds: true },
  'separator',
  {
    kind: 'group',
    id: 'shape',
    label: 'toolbar.group.shape',
    tools: [spec('rect'), spec('ellipse'), spec('diamond'), spec('line'), spec('arrow')],
  },
  'separator',
  {
    kind: 'insert',
    id: 'insert',
    label: 'toolbar.insert',
    items: (['todo', 'table', 'image', 'sticker', 'library', 'washi'] as const).map((id) => ({
      id,
      label: `toolbar.insert.${id}`,
      icon: id,
      key: keyForTool(id),
    })),
  },
  'separator',
  { kind: 'history', id: 'history' },
];

/** The slots without Undo and Redo, and the line before them. */
export function withoutHistory(slots: readonly Slot[]): Slot[] {
  return slots.filter(
    (slot, i) =>
      !(slot !== 'separator' && slot.kind === 'history') &&
      !(
        slot === 'separator' &&
        slots[i + 1] !== 'separator' &&
        (slots[i + 1] as HistorySlot | undefined)?.kind === 'history'
      ),
  );
}

/** Group id → its tools, for `GroupMemory`. */
export function groupTools(slots: readonly Slot[] = SLOTS): Record<string, readonly string[]> {
  const groups: Record<string, readonly string[]> = {};
  for (const slot of slots) {
    if (slot !== 'separator' && slot.kind === 'group') {
      groups[slot.id] = slot.tools.map((t) => t.tool);
    }
  }
  return groups;
}
