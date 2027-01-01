// Hand-drawn drawing shared by shapes, lines, tables and to-do checkboxes: seeded randomness,
// curves as points, the ink strokes outlines are drawn with, and the cache that keeps them.

export { PATH_CACHE_LIMIT, PathCache } from './cache';
export {
  barInk,
  headInk,
  INK_SCALE,
  INK_SHAPES,
  INK_STEP,
  type InkShape,
  inkRetrace,
  inkSides,
  inkStroke,
  lineInk,
  loopInk,
  overshoot,
  polygonInk,
  retraceSpan,
} from './ink';
export { jit, type Rand, seededRandom } from './random';
export {
  catmullPoints,
  cubicPoints,
  type P,
  polyLength,
  pt,
  quadPoints,
  resample,
  slicePoly,
} from './sample';
