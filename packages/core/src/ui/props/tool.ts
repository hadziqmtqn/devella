// Properties of a tool's defaults (a tool is active and nothing is selected): read from
// `getToolOptions` (`getDrawingDefaults` for pen, highlighter and washi tape), set with
// `setTool(tool, options)` (`setDrawingDefaults`), so the next block placed has them. Picking
// another shape or line kind picks that tool. Only the public editor API is used.
//
// `setTool` also picks the tool, so a setting that comes in after the tool changed is dropped: a
// size half typed when the host picks another tool applies as its field loses the focus, and would
// bring the old tool back.

import type { Editor } from '../../api';
import { isDrawingTool } from '../../drawing/settings';
import type { Translate } from '../../i18n';
import type { TextStyle } from '../../model';
import { isBoxShapeKind } from '../../shapes/geometry';
import type { ToolId } from '../../tools';
import { type Prop, type PropScope, type PropValues, type StyleTool, toolType } from './scope';

// The parts of the tools' options the rows use (each tool has some of them).
interface Options {
  style?: TextStyle;
  label?: TextStyle;
  color?: string;
  pinned?: boolean;
  checkStyle?: PropValues['checkStyle'];
  header?: boolean;
  headerFill?: string;
  stroke?: string;
  strokeStyle?: PropValues['strokeStyle'];
  strokeDash?: PropValues['strokeDash'];
  fill?: string | null;
  fillStyle?: PropValues['fillStyle'];
  edges?: PropValues['edges'];
  route?: PropValues['route'];
  size?: number;
  pattern?: PropValues['tapePattern'];
  cover?: boolean;
}

type SetTool = (tool: ToolId, options?: Record<string, unknown>) => void;

/** The scope of `tool`'s defaults; `changed` draws again after a setting that is not in the document. */
export function toolScope(context: {
  editor: Editor;
  t: Translate;
  tool: StyleTool;
  changed(): void;
}): PropScope {
  const { editor, tool, changed } = context;
  const type = toolType(tool);
  const types = new Set([type]);
  const options = (): Options =>
    (isDrawingTool(tool)
      ? editor.getDrawingDefaults(tool)
      : editor.getToolOptions(tool as ToolId)) as Options;
  const value = <P extends Prop>(prop: P): PropValues[P] | undefined =>
    read(tool, options(), prop) as PropValues[P] | undefined;
  const set = <P extends Prop>(prop: P, v: PropValues[P]) => {
    if (isDrawingTool(tool)) {
      const change = drawingChange(prop, v);
      if (change) editor.setDrawingDefaults(tool, change);
    } else if (editor.getTool() !== tool) {
      return;
    } else if (prop === 'shapeKind' || prop === 'lineKind') {
      (editor.setTool as SetTool)(v as ToolId);
    } else {
      const change = toolChange(tool, prop, v);
      if (change) (editor.setTool as SetTool)(tool, change);
    }
    changed();
  };
  return {
    ...context,
    kind: 'tool',
    ids: [],
    elements: [],
    types,
    has: (t) => types.has(t),
    value,
    set,
  };
}

function read(tool: StyleTool, o: Options, prop: Prop): unknown {
  const text = o.style ?? o.label;
  switch (prop) {
    case 'ink':
      if (tool === 'text' || tool === 'note' || tool === 'todo') return o.style?.color;
      return tool === 'pen' ? o.color : o.stroke;
    case 'note':
    case 'card':
      return o.color;
    case 'marker':
    case 'tapeColor':
      return o.color;
    case 'penSize':
    case 'markSize':
    case 'tapeSize':
      return o.size;
    case 'tapePattern':
      return o.pattern;
    case 'tapeCover':
      return o.cover === true;
    case 'pinned':
      return o.pinned;
    case 'edges':
      return o.edges;
    case 'font':
    case 'fontSize':
    case 'align':
      return text?.[prop];
    case 'natural':
      return text ? text.natural === true : undefined;
    case 'shapeKind':
      return isBoxShapeKind(tool) ? tool : undefined;
    case 'lineKind':
      return tool === 'line' || tool === 'arrow' ? tool : undefined;
    case 'checkStyle':
    case 'header':
    case 'headerFill':
    case 'strokeStyle':
    case 'strokeDash':
    case 'fill':
    case 'fillStyle':
    case 'route':
      return o[prop];
    default:
      return undefined;
  }
}

function drawingChange(prop: Prop, v: unknown): Record<string, unknown> | null {
  switch (prop) {
    case 'ink':
    case 'marker':
    case 'tapeColor':
      return { color: v };
    case 'penSize':
    case 'markSize':
    case 'tapeSize':
      return { size: v };
    case 'tapePattern':
      return { pattern: v };
    case 'tapeCover':
      return { cover: v };
    default:
      return null;
  }
}

// `setTool`'s options for `prop` on `tool`: each tool names its colours its own way.
function toolChange(tool: StyleTool, prop: Prop, v: unknown): Record<string, unknown> | null {
  const type = toolType(tool);
  if (prop === 'ink') {
    if (type === 'text') return { color: v };
    if (type === 'note' || type === 'todo') return { ink: v };
    if (type === 'table') return { color: v, stroke: v };
    return { stroke: v };
  }
  if (prop === 'note' || prop === 'card') return { color: v };
  return { [prop]: v };
}
