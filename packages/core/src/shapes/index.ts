export { fillStyleOf, hatchColor, labelInk, meshBase, tone } from './color';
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
export { DEFAULT_LABEL_STYLE, heightForLabel, type LabelLayout, labelLayout } from './label';
export {
  type BoxShapeKind,
  dashArray,
  type FillStyle,
  HATCH_GAP,
  type HatchPaths,
  hatchPaths,
  rectRadius,
  SHAPE_STROKE,
  type ShapeGeometry,
  type ShapePaths,
  seededRandom,
  shapePaths,
} from './paths';
export { renderShape } from './render';
export type { ShapeToolOptions } from './tool';
