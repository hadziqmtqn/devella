// The single-key tool shortcuts: the spec's list (Antarmuka editor: V select, T text, N sticky
// note, R rectangle, O ellipse, D diamond, L line, A arrow, H highlighter, P pen, E eraser) and
// the prototype's keys for the Insert menu and lasso (C to-do list, G table, I image, W washi
// tape, S lasso). One table for the key handler (selection/keys.ts) and the toolbar's tooltips
// and menus. A key whose tool this build does not have yet (lasso #30, pen, highlighter and eraser
// #28, image #36, washi tape #35) does nothing until that tool is registered; nothing here needs
// to change then. Shortcuts with Ctrl/Cmd are handled in selection/keys.ts.

/** A tool a single key picks, including tools later milestones add. */
export type ShortcutTool =
  | 'select'
  | 'lasso'
  | 'text'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'highlighter'
  | 'pen'
  | 'eraser'
  | 'todo'
  | 'table'
  | 'image'
  | 'washi';

/** Lower-case key → tool. */
export const TOOL_SHORTCUTS: Readonly<Record<string, ShortcutTool>> = Object.freeze({
  v: 'select',
  s: 'lasso',
  t: 'text',
  n: 'note',
  r: 'rect',
  o: 'ellipse',
  d: 'diamond',
  l: 'line',
  a: 'arrow',
  h: 'highlighter',
  p: 'pen',
  e: 'eraser',
  c: 'todo',
  g: 'table',
  i: 'image',
  w: 'washi',
});

/** The tool `key` picks, or undefined. */
export function toolForKey(key: string): ShortcutTool | undefined {
  const lower = key.toLowerCase();
  return Object.hasOwn(TOOL_SHORTCUTS, lower) ? TOOL_SHORTCUTS[lower] : undefined;
}

/** The key (upper case, as shown in a tooltip) that picks `tool`, or undefined. */
export function keyForTool(tool: string): string | undefined {
  for (const [key, value] of Object.entries(TOOL_SHORTCUTS)) {
    if (value === tool) return key.toUpperCase();
  }
  return undefined;
}
