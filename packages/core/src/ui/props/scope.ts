// What the settings panel and the tool strip set a style on: selected blocks, or a tool's
// defaults (a tool is active and nothing is selected). Both read and write the same named
// properties (the prototype's `curVal` and `applyProp`), so a row is built once for either.
// Pure: no DOM.

import type { Editor } from '../../api';
import { type DrawingTool, isDrawingTool, type TapePattern } from '../../drawing/settings';
import type { Translate } from '../../i18n';
import type { LineKind } from '../../lines/commands';
import type { CheckStyle, Element, LineHead, LineRoute, Sloppiness, TextStyle } from '../../model';
import { isLine } from '../../model/geometry';
import type { ListStyle } from '../../richtext/format';
import { isBoxShapeKind } from '../../shapes/geometry';
import type { BoxShapeKind, FillStyle } from '../../shapes/paths';
import type { Frozen } from '../../store';

/** The kinds of block the panel tells apart (the prototype's `typeKey`). */
export type BlockType =
  | 'text'
  | 'note'
  | 'box'
  | 'line'
  | 'stroke'
  | 'highlight'
  | 'tape'
  | 'todo'
  | 'table'
  | 'image'
  | 'sticker';

/** The tools whose defaults the strip and the panel show. */
export type StyleTool = DrawingTool | BoxShapeKind | LineKind | 'text' | 'note' | 'todo' | 'table';

const BLOCK_TOOLS: readonly unknown[] = ['text', 'note', 'todo', 'table', 'line', 'arrow'];

/** Whether `tool` has defaults the strip and the panel show. */
export function isStyleTool(tool: unknown): tool is StyleTool {
  return isDrawingTool(tool) || isBoxShapeKind(tool) || BLOCK_TOOLS.includes(tool);
}

export function blockType(el: Frozen<Element>): BlockType {
  if (el.type === 'shape') return isLine(el) ? 'line' : 'box';
  return el.type;
}

/** The kind of block `tool` places. */
export function toolType(tool: StyleTool): BlockType {
  if (isBoxShapeKind(tool)) return 'box';
  switch (tool) {
    case 'line':
    case 'arrow':
      return 'line';
    case 'pen':
      return 'stroke';
    case 'highlighter':
      return 'highlight';
    case 'washi':
      return 'tape';
    default:
      return tool;
  }
}

/** The properties a row reads and sets, and their values. */
export interface PropValues {
  /** Ink, a shape's or line's stroke, a table's grid and text, a pen stroke's colour. */
  ink: string;
  fill: string | null;
  fillStyle: FillStyle;
  edges: 'sharp' | 'round';
  /** A sticky note's colour. */
  note: string;
  pinned: boolean;
  /** A to-do list's card colour. */
  card: string;
  header: boolean;
  headerFill: string;
  /** A highlighter stroke's colour. */
  marker: string;
  penSize: number;
  markSize: number;
  tapeColor: string;
  tapePattern: TapePattern;
  tapeSize: number;
  tapeCover: boolean;
  font: string;
  fontSize: number;
  natural: boolean;
  align: TextStyle['align'];
  checkStyle: CheckStyle;
  /** Text highlight: a colour, or null for none. */
  textMark: string | null;
  list: ListStyle;
  strokeDash: 'solid' | 'dashed' | 'dotted';
  strokeStyle: Sloppiness;
  route: LineRoute;
  shapeKind: BoxShapeKind;
  lineKind: LineKind;
  startHead: LineHead;
  endHead: LineHead;
}

export type Prop = keyof PropValues;

/** What rows are built for, and how they read and set properties. */
export interface PropScope {
  readonly editor: Editor;
  readonly t: Translate;
  /** Selected blocks, or a tool's defaults. */
  readonly kind: 'selection' | 'tool';
  readonly ids: readonly string[];
  readonly elements: readonly Frozen<Element>[];
  /** The active tool, for `kind: 'tool'`. */
  readonly tool: StyleTool | null;
  readonly types: ReadonlySet<BlockType>;
  has(type: BlockType): boolean;
  /** The value every target shares, or undefined when they differ or none has it. */
  value<P extends Prop>(prop: P): PropValues[P] | undefined;
  /** Sets `prop`; calls with the same `gesture` are one undo step (a slider drag). */
  set<P extends Prop>(prop: P, value: PropValues[P], gesture?: string): void;
}
