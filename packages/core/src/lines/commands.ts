// Making and changing lines and arrows: Draft functions, so each runs inside a store change (one
// undo step). Where attached ends sit is not set here: the store's sync (sync.ts) puts them on
// their blocks after every change.

import { newId } from '../model/create';
import { isLine, type Point } from '../model/geometry';
import type { Binding, LineHead, LineRoute, ShapeElement, TextStyle } from '../model/types';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt } from '../selection/commands';
import { newSeed } from '../shapes/commands';
import type { Draft } from '../store';
import { setHeads } from './heads';
import { DEFAULT_LINE_LABEL_STYLE } from './label';
import { drawingBend, isLineRoute } from './route';

/** Lines and arrows: what the line and arrow tools make. */
export type LineKind = 'line' | 'arrow';

/** How lines look: the settings of new lines and arrows, and what `updateLines` changes. */
export interface LineStyle {
  /** Stroke and label colour: hex, or 'auto' (dark on paper, light on a dark canvas). */
  stroke?: string;
  /** Sloppiness: neat lines, or hand-drawn with a seeded wobble. */
  strokeStyle?: 'neat' | 'hand';
  strokeDash?: 'solid' | 'dashed' | 'dotted';
  /** How much a hand-drawn line wobbles: 0–3, default 1. */
  wobble?: number;
  /** Straight, a curve (with a bend handle), an elbow, or an S-curve (`smooth`). */
  route?: LineRoute;
  /** Label font family, for example 'Patrick Hand' (the default) or 'Caveat'. */
  font?: string;
  /** Label size, px. */
  fontSize?: number;
}

/** What `updateLines` changes: a style, and what is at the line's ends. */
export interface LineChanges extends LineStyle {
  /**
   * A plain line, which has no heads, or an arrow, with an arrowhead at its end. `line` removes
   * the heads of both ends; `arrow` takes the place of the end's and keeps the start's.
   */
  shape?: LineKind;
  /** The head at the start: none, an arrowhead, or a crow's foot. */
  startHead?: LineHead;
  /** The head at the end. `none` makes an arrow a line, and `arrow` a line an arrow. */
  endHead?: LineHead;
}

/** What a new line or arrow looks like. */
export interface LineDefaults {
  stroke: string;
  strokeStyle: 'neat' | 'hand';
  strokeDash: 'solid' | 'dashed' | 'dotted';
  wobble: number;
  route: LineRoute;
  /** The label's style; its colour follows `stroke`. */
  label: TextStyle;
}

/** The prototype's defaults: automatic ink, hand-drawn, straight. */
export const DEFAULT_LINE: Readonly<LineDefaults> = Object.freeze({
  stroke: 'auto',
  strokeStyle: 'hand',
  strokeDash: 'solid',
  wobble: 1,
  route: 'straight',
  label: DEFAULT_LINE_LABEL_STYLE,
});

/** Length of a line made with a click, px: it runs right from where it was clicked. */
export const CLICK_LENGTH = 160;

const DASHES = new Set(['solid', 'dashed', 'dotted']);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const color = (c: unknown): c is string => typeof c === 'string' && c.length > 0;

/**
 * `base` with the valid fields of `style` applied. Values of the wrong type are ignored, so a bad
 * option can't make a document that fails to load.
 */
export function lineDefaults(base: LineDefaults, style: LineStyle): LineDefaults {
  const next = { ...base, label: { ...base.label } };
  if (color(style.stroke)) {
    next.stroke = style.stroke;
    next.label.color = style.stroke;
  }
  if (style.strokeStyle === 'neat' || style.strokeStyle === 'hand') {
    next.strokeStyle = style.strokeStyle;
  }
  if (DASHES.has(style.strokeDash as string)) {
    next.strokeDash = style.strokeDash as LineDefaults['strokeDash'];
  }
  if (finite(style.wobble)) next.wobble = Math.min(3, Math.max(0, style.wobble));
  if (isLineRoute(style.route)) next.route = style.route;
  if (color(style.font)) next.label.font = style.font;
  if (finite(style.fontSize) && style.fontSize > 0) next.label.fontSize = style.fontSize;
  return next;
}

/** What a new line's ends attach to. */
export interface LineEnds {
  startBinding?: Binding | null;
  endBinding?: Binding | null;
}

/**
 * Adds a line or arrow from `from` to `to` (world coordinates) on top of the sheet under `from`
 * (or on the canvas). Without `to` (a click) it runs `CLICK_LENGTH` px to the right. Returns its id.
 */
export function addLine(
  draft: Draft,
  kind: LineKind,
  from: Point,
  to: Point | null,
  defaults: LineDefaults,
  ends: LineEnds = {},
): string {
  const doc = draft.document;
  const sheet = sheetAt(doc, from);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  const end = to ?? { x: from.x + CLICK_LENGTH, y: from.y };
  const id = newId('el');
  const el: ShapeElement = {
    id,
    type: 'shape',
    shape: kind,
    parentId: sheet?.id ?? null,
    x: from.x - o.x,
    y: from.y - o.y,
    rotation: 0,
    z: maxZ(doc.elements, sheet?.id ?? null) + 1,
    locked: false,
    width: end.x - from.x,
    height: end.y - from.y,
    stroke: defaults.stroke,
    fill: null,
    strokeStyle: defaults.strokeStyle,
    wobble: defaults.wobble,
    seed: newSeed(),
    route: defaults.route,
    bend: defaults.route === 'curve' ? drawingBend(end.x - from.x, end.y - from.y) : 0,
  };
  if (defaults.strokeDash !== 'solid') el.strokeDash = defaults.strokeDash;
  if (ends.startBinding) el.startBinding = { ...ends.startBinding };
  if (ends.endBinding) el.endBinding = { ...ends.endBinding };
  draft.addElement(el);
  return id;
}

/**
 * Moves the far end of line `id`, being drawn, to world point `to`, attached to `binding` (or to
 * nothing). A curve bends by a fifth of its length while it is drawn.
 */
export function drawLineTo(draft: Draft, id: string, to: Point, binding: Binding | null): void {
  const el = draft.element(id);
  if (!el || !isLine(el)) return;
  const origin = el.parentId === null ? undefined : sheetOrigins(draft.document).get(el.parentId);
  draft.updateElement(id, (edit) => {
    if (edit.type !== 'shape') return;
    edit.width = to.x - (origin?.x ?? 0) - edit.x;
    edit.height = to.y - (origin?.y ?? 0) - edit.y;
    if (binding) edit.endBinding = { ...binding };
    else delete edit.endBinding;
    if (edit.route === 'curve') edit.bend = drawingBend(edit.width, edit.height);
  });
}

/** Whether both ends of `el` are tied to table rows. */
export function rowToRow(el: Pick<ShapeElement, 'startBinding' | 'endBinding'>): boolean {
  return el.startBinding?.row !== undefined && el.endBinding?.row !== undefined;
}

/**
 * Applies `changes` to the lines and arrows among `ids` (locked ones too: a lock keeps a line in
 * place, not its look). Returns the ids that changed.
 */
export function updateLines(draft: Draft, ids: Iterable<string>, changes: LineChanges): string[] {
  const out: string[] = [];
  for (const id of new Set(ids)) {
    const el = draft.element(id);
    if (!el || !isLine(el)) continue;
    const changed = draft.updateElement(id, (edit) => {
      if (edit.type === 'shape') applyChanges(edit, changes);
    });
    if (changed) out.push(id);
  }
  return out;
}

function applyChanges(el: ShapeElement, c: LineChanges): void {
  setHeads(el, c);
  if (color(c.stroke)) {
    el.stroke = c.stroke;
    if (el.label) el.label.style.color = c.stroke;
  }
  if (c.strokeStyle === 'neat' || c.strokeStyle === 'hand') el.strokeStyle = c.strokeStyle;
  if (c.strokeDash === 'solid') delete el.strokeDash;
  else if (c.strokeDash === 'dashed' || c.strokeDash === 'dotted') el.strokeDash = c.strokeDash;
  if (finite(c.wobble)) el.wobble = Math.min(3, Math.max(0, c.wobble));
  if (isLineRoute(c.route) && c.route !== (el.route ?? 'straight')) {
    el.route = c.route;
    // A new curve bends by a fifth of its length; other routes start without a bend.
    el.bend = c.route === 'curve' ? drawingBend(el.width, el.height) : 0;
  }
  if (el.label && color(c.font)) el.label.style.font = c.font;
  if (el.label && finite(c.fontSize) && c.fontSize > 0) el.label.style.fontSize = c.fontSize;
}

/** A label for line `el` in the style new labels get: the defaults', coloured like the stroke. */
export function newLineLabel(el: ShapeElement, defaults: LineDefaults): ShapeElement['label'] {
  return { text: '', verticalAlign: 'middle', style: { ...defaults.label, color: el.stroke } };
}
