// Making and changing shapes: Draft functions, so each runs inside a store change (one undo step).

import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { ShapeElement, TextStyle } from '../model/types';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt } from '../selection/commands';
import type { Draft } from '../store';
import { type BoxShape, isBoxShape, isBoxShapeKind } from './geometry';
import { DEFAULT_LABEL_STYLE, heightForLabel } from './label';
import type { BoxShapeKind, FillStyle } from './paths';

/** How shapes look: the settings of new shapes, and what `updateShapes` changes. */
export interface ShapeStyle {
  /** Outline and label colour: hex, or 'auto' (dark on paper, light on a dark canvas). */
  stroke?: string;
  /** Background: hex, or null for none. */
  fill?: string | null;
  fillStyle?: FillStyle;
  /** Rectangles only. */
  edges?: 'sharp' | 'round';
  /** Sloppiness: neat lines, or hand-drawn with a seeded wobble. */
  strokeStyle?: 'neat' | 'hand';
  strokeDash?: 'solid' | 'dashed' | 'dotted';
  /** How much a hand-drawn outline wobbles: 0–3, default 1. */
  wobble?: number;
  /** Label font family, for example 'Patrick Hand' (the default) or 'Caveat'. */
  font?: string;
  /** Label size, px. */
  fontSize?: number;
  /** Label alignment. */
  align?: 'left' | 'center' | 'right';
  /** Label handwriting: natural (true) or uniform letters. */
  natural?: boolean;
}

/** What `updateShapes` changes: a style, and the kind (the label and the rest are kept). */
export interface ShapeChanges extends ShapeStyle {
  shape?: BoxShapeKind;
}

/** What a new shape looks like. */
export interface ShapeDefaults {
  stroke: string;
  fill: string | null;
  fillStyle: FillStyle;
  edges: 'sharp' | 'round';
  strokeStyle: 'neat' | 'hand';
  strokeDash: 'solid' | 'dashed' | 'dotted';
  wobble: number;
  /** The label's style; its colour follows `stroke`. */
  label: TextStyle;
}

/**
 * The prototype's defaults: automatic ink, no fill (outline only), round edges, hand-drawn.
 * Shapes made before keep the fill they were saved with.
 */
export const DEFAULT_SHAPE: Readonly<ShapeDefaults> = Object.freeze({
  stroke: 'auto',
  fill: null,
  fillStyle: 'solid',
  edges: 'round',
  strokeStyle: 'hand',
  strokeDash: 'solid',
  wobble: 1,
  label: DEFAULT_LABEL_STYLE,
});

/** A shape made with a click, px (the prototype's sizes). */
export const SHAPE_SIZE: Readonly<Record<BoxShapeKind, { width: number; height: number }>> =
  Object.freeze({
    rect: { width: 180, height: 100 },
    ellipse: { width: 170, height: 110 },
    diamond: { width: 160, height: 120 },
  });

/** A seed for a new hand-drawn shape. Stored with it, so it is drawn the same everywhere. */
export function newSeed(): number {
  return Math.floor(Math.random() * 1e9);
}

type TextAlign = TextStyle['align'];
const ALIGNS = new Set(['left', 'center', 'right']);
const FILL_STYLES = new Set(['solid', 'hachure', 'cross', 'dots']);
const DASHES = new Set(['solid', 'dashed', 'dotted']);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const color = (c: unknown): c is string => typeof c === 'string' && c.length > 0;

/**
 * `base` with the valid fields of `style` applied. Values of the wrong type are ignored, so a bad
 * option can't make a document that fails to load.
 */
export function shapeDefaults(base: ShapeDefaults, style: ShapeStyle): ShapeDefaults {
  const next = { ...base, label: { ...base.label } };
  if (color(style.stroke)) {
    next.stroke = style.stroke;
    next.label.color = style.stroke;
  }
  if (style.fill === null || color(style.fill)) next.fill = style.fill;
  if (FILL_STYLES.has(style.fillStyle as string)) next.fillStyle = style.fillStyle as FillStyle;
  if (style.edges === 'sharp' || style.edges === 'round') next.edges = style.edges;
  if (style.strokeStyle === 'neat' || style.strokeStyle === 'hand') {
    next.strokeStyle = style.strokeStyle;
  }
  if (DASHES.has(style.strokeDash as string)) {
    next.strokeDash = style.strokeDash as ShapeDefaults['strokeDash'];
  }
  if (finite(style.wobble)) next.wobble = Math.min(3, Math.max(0, style.wobble));
  if (color(style.font)) next.label.font = style.font;
  if (finite(style.fontSize) && style.fontSize > 0) next.label.fontSize = style.fontSize;
  if (ALIGNS.has(style.align as string)) next.label.align = style.align as TextAlign;
  if (style.natural === true) next.label.natural = true;
  else if (style.natural === false) delete next.label.natural;
  return next;
}

/** A box from two corners, in world coordinates; Shift makes it square from the first corner. */
export function boxFrom(a: Point, b: Point, square: boolean): { from: Point; to: Point } {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (square) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * m;
    dy = Math.sign(dy || 1) * m;
  }
  return { from: a, to: { x: a.x + dx, y: a.y + dy } };
}

/**
 * Adds a shape on top of the sheet under `from` (or on the canvas): the box from `from` to `to`,
 * or without `to` (a click) a shape of the default size centred on `from`. Returns its id.
 */
export function addShape(
  draft: Draft,
  kind: BoxShapeKind,
  from: Point,
  to: Point | null,
  defaults: ShapeDefaults,
): string {
  const doc = draft.document;
  const sheet = sheetAt(doc, from);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  const size = SHAPE_SIZE[kind];
  const x1 = to ? Math.min(from.x, to.x) : from.x - size.width / 2;
  const y1 = to ? Math.min(from.y, to.y) : from.y - size.height / 2;
  const id = newId('el');
  const el: ShapeElement = {
    id,
    type: 'shape',
    shape: kind,
    parentId: sheet?.id ?? null,
    x: x1 - o.x,
    y: y1 - o.y,
    rotation: 0,
    z: maxZ(doc.elements, sheet?.id ?? null) + 1,
    locked: false,
    width: to ? Math.max(1, Math.abs(to.x - from.x)) : size.width,
    height: to ? Math.max(1, Math.abs(to.y - from.y)) : size.height,
    stroke: defaults.stroke,
    fill: defaults.fill,
    fillStyle: defaults.fillStyle,
    strokeStyle: defaults.strokeStyle,
    wobble: defaults.wobble,
    seed: newSeed(),
  };
  if (kind === 'rect') el.edges = defaults.edges;
  if (defaults.strokeDash !== 'solid') el.strokeDash = defaults.strokeDash;
  draft.addElement(el);
  return id;
}

/** Sets the box of shape `id` to the one from `from` to `to` (world coordinates). */
export function resizeShape(draft: Draft, id: string, from: Point, to: Point): void {
  const el = draft.element(id);
  if (!el) return;
  const origin = el.parentId === null ? undefined : sheetOrigins(draft.document).get(el.parentId);
  draft.updateElement(id, (edit) => {
    if (edit.type !== 'shape') return;
    edit.x = Math.min(from.x, to.x) - (origin?.x ?? 0);
    edit.y = Math.min(from.y, to.y) - (origin?.y ?? 0);
    edit.width = Math.max(1, Math.abs(to.x - from.x));
    edit.height = Math.max(1, Math.abs(to.y - from.y));
  });
}

/**
 * Applies `changes` to the rectangles, ellipses and diamonds among `ids` (locked ones too: a
 * lock keeps a block in place, not its look). Changing the kind keeps the label, colours and
 * attached lines. Returns the ids that changed.
 */
export function updateShapes(draft: Draft, ids: Iterable<string>, changes: ShapeChanges): string[] {
  const out: string[] = [];
  for (const id of new Set(ids)) {
    const el = draft.element(id);
    if (!isBoxShape(el)) continue;
    const changed = draft.updateElement(id, (edit) => {
      if (edit.type !== 'shape') return;
      applyChanges(edit, changes);
    });
    if (changed) out.push(id);
  }
  return out;
}

function applyChanges(el: ShapeElement, c: ShapeChanges): void {
  if (isBoxShapeKind(c.shape)) el.shape = c.shape;
  if (color(c.stroke)) {
    el.stroke = c.stroke;
    // One colour for the outline and the words inside (spec: "Warna garis dan teks di dalam bentuk").
    if (el.label) el.label.style.color = c.stroke;
  }
  if (c.fill === null || color(c.fill)) el.fill = c.fill;
  if (FILL_STYLES.has(c.fillStyle as string)) el.fillStyle = c.fillStyle as FillStyle;
  if ((c.edges === 'sharp' || c.edges === 'round') && el.shape === 'rect') el.edges = c.edges;
  if (c.strokeStyle === 'neat' || c.strokeStyle === 'hand') el.strokeStyle = c.strokeStyle;
  if (c.strokeDash === 'solid') delete el.strokeDash;
  else if (c.strokeDash === 'dashed' || c.strokeDash === 'dotted') el.strokeDash = c.strokeDash;
  if (finite(c.wobble)) el.wobble = Math.min(3, Math.max(0, c.wobble));
  if (el.label && color(c.font)) el.label.style.font = c.font;
  if (el.label && finite(c.fontSize) && c.fontSize > 0) el.label.style.fontSize = c.fontSize;
  if (el.label && ALIGNS.has(c.align as string)) el.label.style.align = c.align as TextAlign;
  if (el.label && c.natural === true) el.label.style.natural = true;
  else if (el.label && c.natural === false) delete el.label.style.natural;
  // A new kind or size of type can need more room for the same words.
  if (el.label && (c.shape || c.font || c.fontSize)) fitLabel(el);
}

/** Grows `el` downwards until its label fits inside (it never shrinks). */
export function fitLabel(el: ShapeElement): void {
  if (!isBoxShapeKind(el.shape)) return;
  const height = heightForLabel(el as BoxShape);
  if (height <= Math.abs(el.height)) return;
  if (el.height < 0) el.y += el.height;
  el.height = height;
}

/** A label for `el` in the style new labels get: the defaults', coloured like the outline. */
export function newLabel(el: ShapeElement, defaults: ShapeDefaults): ShapeElement['label'] {
  return {
    text: '',
    verticalAlign: 'middle',
    style: { ...defaults.label, color: el.stroke },
  };
}
