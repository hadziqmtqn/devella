// What the settings panel is for (spec, "Panel gaya": the selected blocks, the selected page, the
// canvas, or the active tool) and its title. A page or the canvas asked for directly comes first,
// then the selection, then a drawing tool; a pinned panel with none of them shows the canvas.
// Pure.

import type { Translate } from '../../i18n';
import type { Document, Element, Sheet } from '../../model';
import type { Frozen } from '../../store';
import { bubbleKind } from '../bubble/contents';
import { isStyleTool, type StyleTool } from '../props/scope';
import type { PanelPlace } from './state';

export type PanelTarget =
  | { kind: 'selection'; ids: readonly string[]; elements: readonly Frozen<Element>[] }
  | { kind: 'tool'; tool: StyleTool }
  | { kind: 'page'; sheet: Frozen<Sheet> }
  | { kind: 'canvas' };

export interface TargetInput {
  doc: Frozen<Document>;
  selection: readonly string[];
  tool: string;
  place: PanelPlace | null;
  pinned: boolean;
}

/** What the panel would show now, or null for nothing. */
export function panelTarget({
  doc,
  selection,
  tool,
  place,
  pinned,
}: TargetInput): PanelTarget | null {
  if (place?.kind === 'canvas') return { kind: 'canvas' };
  if (place?.kind === 'page') {
    const sheet = doc.sheets.find((s) => s.id === place.sheet);
    if (sheet) return { kind: 'page', sheet };
  }
  if (selection.length > 0) {
    const wanted = new Set(selection);
    const elements = doc.elements.filter((el) => wanted.has(el.id));
    if (elements.length > 0) return { kind: 'selection', ids: selection, elements };
  }
  if (isStyleTool(tool)) return { kind: 'tool', tool };
  return pinned ? { kind: 'canvas' } : null;
}

/** Whether the panel shows `target`: pinned, asked for, or a page or the canvas (always direct). */
export function panelShown(
  target: PanelTarget | null,
  state: { open: boolean; pinned: boolean },
): boolean {
  if (!target) return false;
  return state.pinned || state.open || target.kind === 'page' || target.kind === 'canvas';
}

/** A tool's defaults are those of the next block it makes: "New text", but "Pen". */
const TOOL_TITLES: Readonly<Record<StyleTool, string>> = {
  text: 'panel.tool.text',
  note: 'panel.tool.note',
  todo: 'panel.tool.todo',
  table: 'panel.tool.table',
  pen: 'toolbar.tool.pen',
  highlighter: 'toolbar.tool.highlighter',
  washi: 'toolbar.insert.washi',
  rect: 'panel.tool.rect',
  ellipse: 'panel.tool.ellipse',
  diamond: 'panel.tool.diamond',
  line: 'panel.tool.line',
  arrow: 'panel.tool.arrow',
};

/**
 * The panel's title: the kind of block ("Shape" for any rectangle, ellipse or diamond, "Line" for
 * lines and arrows, as the Shape and Line type rows tell them apart), "3 elements selected", the
 * tool, the page's name.
 */
export function targetTitle(t: Translate, target: PanelTarget): string {
  switch (target.kind) {
    case 'canvas':
      return t('panel.canvas');
    case 'page':
      return target.sheet.name;
    case 'tool':
      return t(TOOL_TITLES[target.tool]);
    case 'selection': {
      const { elements } = target;
      const first = elements[0];
      if (elements.length === 1 && first) return kindName(t, first);
      const group = first?.groupId;
      if (group !== undefined && elements.every((el) => el.groupId === group)) {
        return t('panel.groupTitle', { count: elements.length });
      }
      return t('panel.elements', { count: elements.length });
    }
  }
}

function kindName(t: Translate, el: Frozen<Element>): string {
  switch (bubbleKind(el)) {
    case 'shape':
      return t('panel.kind.shape');
    case 'line':
      return t('menu.kind.line');
    case 'text':
      return t('menu.kind.text');
    case 'note':
      return t('menu.kind.note');
    case 'todo':
      return t('menu.kind.todo');
    case 'table':
      return t('menu.kind.table');
    case 'stroke':
      return t('panel.kind.stroke');
    case 'highlight':
      return t('toolbar.tool.highlighter');
    case 'tape':
      return t('toolbar.insert.washi');
    case 'image':
      return t('toolbar.insert.image');
    default:
      return t('panel.kind.sticker');
  }
}
