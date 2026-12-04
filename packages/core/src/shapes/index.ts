export { fillStyleOf, labelInk } from './color';
export {
  addShape,
  DEFAULT_SHAPE,
  fitLabel,
  newSeed,
  SHAPE_SIZE,
  type ShapeChanges,
  type ShapeDefaults,
  type ShapeStyle,
  updateShapes,
} from './commands';
export {
  BOX_SHAPES,
  type BoxShape,
  hitsShape,
  isBoxShape,
  isBoxShapeKind,
  labelArea,
  outlinePoint,
  shapeOutline,
} from './geometry';
export { HATCH_GAP } from './hatch';
export { DEFAULT_LABEL_STYLE, heightForLabel, type LabelLayout, labelLayout } from './label';
export { rectRadius } from './outline';
export {
  type BoxShapeKind,
  dashArray,
  type FillStyle,
  type HatchPaths,
  hatchPaths,
  INK_WIDTH,
  SHAPE_STROKE,
  type ShapeGeometry,
  type ShapePaths,
  shadePaths,
  shapePaths,
} from './paths';
export { renderShape } from './render';
export { SHADE_MIN_SIDE } from './shade';
export type { ShapeToolOptions } from './tool';
