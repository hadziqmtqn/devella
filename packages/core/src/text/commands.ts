// Making text boxes and sticky notes: Draft functions, so each runs inside a store change.

import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { NoteElement, TextElement, TextStyle } from '../model/types';
import { sheetOrigins } from '../pages';
import { firstBaseline } from '../ruled/placement';
import { maxZ, sheetAt } from '../selection/commands';
import type { Draft } from '../store';
import { DEFAULT_TEXT_STYLE, NOTE_COLORS, NOTE_PADDING } from './blocks';

/** What a new text box looks like. */
export interface TextDefaults {
  style: TextStyle;
}

/** What a new sticky note looks like. */
export interface NoteDefaults {
  style: TextStyle;
  /** Background, one of NOTE_COLORS or any colour. */
  color: string;
  /** A push pin instead of tape. */
  pinned: boolean;
}

/** New text boxes and notes are written in natural handwriting; older blocks stay uniform. */
const NEW_TEXT_STYLE: Readonly<TextStyle> = Object.freeze({ ...DEFAULT_TEXT_STYLE, natural: true });

export const DEFAULT_TEXT: Readonly<TextDefaults> = Object.freeze({ style: NEW_TEXT_STYLE });
export const DEFAULT_NOTE: Readonly<NoteDefaults> = Object.freeze({
  style: NEW_TEXT_STYLE,
  color: NOTE_COLORS.yellow as string,
  pinned: false,
});

/** A note made with a click, px (the prototype's size). */
const NOTE_SIZE = { width: 230, height: 160 };
/** Smallest box a drag makes. */
const MIN_DRAG = { text: 40, noteWidth: 80, noteHeight: 60 };

/**
 * Where a new block goes, in world coordinates: a click (`point`) or a dragged box (`box`, from
 * `point` to `to`).
 */
export interface Placement {
  point: Point;
  /** The other corner of a dragged box. */
  to?: Point;
  /**
   * On ruled paper: the text's first baseline sits on world y `rule`, its lines take rules
   * `spacing` apart, and a click's text starts at world x `x` (the margin, near it).
   */
  ruled?: { x: number; rule: number; spacing: number };
}

/**
 * Adds an empty text box on top of the sheet under `at.point` (or on the canvas). A click makes
 * a box that follows its text, centred on the click's line; a drag makes a box of that width
 * that wraps. Returns its id.
 */
export function addTextBlock(draft: Draft, at: Placement, defaults: TextDefaults): string {
  const { parentId, o } = parentAt(draft, at.point);
  const style = structuredClone(defaults.style) as TextStyle;
  const line = style.fontSize * style.lineHeight;
  const { ruled } = at;
  if (ruled) style.ruled = ruled.spacing;
  else delete style.ruled;
  const left = at.to ? Math.min(at.point.x, at.to.x) : (ruled?.x ?? at.point.x);
  const top = ruled
    ? ruled.rule - firstBaseline(style, ruled.spacing)
    : at.to
      ? at.point.y
      : at.point.y - line / 2;
  const id = newId('el');
  const el: TextElement = {
    id,
    type: 'text',
    parentId,
    x: left - o.x,
    y: top - o.y,
    rotation: 0,
    z: maxZ(draft.document.elements, parentId) + 1,
    locked: false,
    text: '',
    style,
    width: at.to ? Math.max(MIN_DRAG.text, Math.abs(at.to.x - at.point.x)) : MIN_DRAG.text,
    autoWidth: !at.to,
  };
  draft.addElement(el);
  return id;
}

/**
 * Adds an empty sticky note on top of the sheet under `at.point` (or on the canvas): a click puts
 * a 230 × 160 note's corner just up and left of it, a drag makes a note of that box. Returns its id.
 */
export function addNote(draft: Draft, at: Placement, defaults: NoteDefaults): string {
  const { parentId, o } = parentAt(draft, at.point);
  const { point, to } = at;
  const id = newId('el');
  const el: NoteElement = {
    id,
    type: 'note',
    parentId,
    x: (to ? Math.min(point.x, to.x) : point.x - 24) - o.x,
    y: (to ? Math.min(point.y, to.y) : point.y - 24) - o.y,
    rotation: 0,
    z: maxZ(draft.document.elements, parentId) + 1,
    locked: false,
    text: '',
    style: structuredClone(defaults.style) as TextStyle,
    width: to ? Math.max(MIN_DRAG.noteWidth, Math.abs(to.x - point.x)) : NOTE_SIZE.width,
    minHeight: to ? Math.max(MIN_DRAG.noteHeight, Math.abs(to.y - point.y)) : NOTE_SIZE.height,
    color: defaults.color,
    padding: NOTE_PADDING,
  };
  if (defaults.pinned) el.pinned = true;
  draft.addElement(el);
  return id;
}

function parentAt(draft: Draft, p: Point): { parentId: string | null; o: Point } {
  const doc = draft.document;
  const sheet = sheetAt(doc, p);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  return { parentId: sheet?.id ?? null, o };
}
