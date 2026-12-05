// The block a recognised pen stroke becomes (spec, "Coretan jadi bentuk": saved as a shape in the
// pen's colour). As in the prototype it is hand-drawn with the default wobble and no fill; a line
// is a straight line with no arrowhead. It goes where the stroke would have gone: the sheet the
// stroke starts on, in that sheet's coordinates, or the canvas.

import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { ShapeElement } from '../model/types';
import { maxZ } from '../selection/duplicate';
import { DEFAULT_SHAPE, newSeed } from '../shapes/commands';
import type { Draft } from '../store';
import { inkTarget } from './commands';
import type { RecognisedShape } from './recognise';

const round = (v: number) => Math.round(v * 100) / 100;

/** What the shape is drawn like: the pen's colour and a seed for its hand-drawn outline. */
export interface InkShapeLook {
  color: string;
  seed: number;
}

/**
 * `shape` as an element of the sheet drawn at `origin` (`parentId`, null: the canvas), at z 0
 * with id `id`. Used for the preview while the pen is held and for the shape that is added.
 */
export function inkShapeElement(
  shape: RecognisedShape,
  look: InkShapeLook,
  origin: Point,
  parentId: string | null,
  id: string,
): ShapeElement {
  const base = {
    id,
    type: 'shape' as const,
    parentId,
    rotation: 0,
    z: 0,
    locked: false,
    stroke: look.color,
    fill: null,
    strokeStyle: DEFAULT_SHAPE.strokeStyle,
    wobble: DEFAULT_SHAPE.wobble,
    seed: look.seed,
  };
  if (shape.kind === 'line') {
    return {
      ...base,
      shape: 'line',
      x: round(shape.from.x - origin.x),
      y: round(shape.from.y - origin.y),
      width: round(shape.to.x - shape.from.x),
      height: round(shape.to.y - shape.from.y),
      route: 'straight',
      bend: 0,
    };
  }
  const el: ShapeElement = {
    ...base,
    shape: shape.kind,
    x: round(shape.x - origin.x),
    y: round(shape.y - origin.y),
    width: round(shape.width),
    height: round(shape.height),
    fillStyle: DEFAULT_SHAPE.fillStyle,
  };
  if (shape.kind === 'rect') el.edges = DEFAULT_SHAPE.edges;
  return el;
}

/** A fresh look in the pen's `color`. */
export function inkShapeLook(color: string): InkShapeLook {
  return { color, seed: newSeed() };
}

/**
 * Adds `shape`, recognised from a stroke that started at `start` (world), on top of that stroke's
 * sheet or the canvas. Returns its id.
 */
export function addInkShape(
  draft: Draft,
  shape: RecognisedShape,
  start: Point,
  look: InkShapeLook,
): string {
  const doc = draft.document;
  const { sheet, origin } = inkTarget(doc, start);
  const parentId = sheet?.id ?? null;
  const el = inkShapeElement(shape, look, origin, parentId, newId('el'));
  el.z = maxZ(doc.elements, parentId) + 1;
  draft.addElement(el);
  return el.id;
}
