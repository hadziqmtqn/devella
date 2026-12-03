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
export { HATCH_GAP } from './hatch';
export { DEFAULT_LABEL_STYLE, heightForLabel, type LabelLayout, labelLayout } from './label';
export { rectRadius } from './outline';
export {
  type BoxShapeKind,
  dashArray,
  type FillStyle,
  type HatchPaths,
  hatchPaths,
  SHAPE_STROKE,
  type ShapeGeometry,
  type ShapePaths,
  shapePaths,
} from './paths';
export { renderShape } from './render';
export { seededRandom } from './sketch';
export type { ShapeToolOptions } from './tool';
