// Freehand ink (M4): the pen, the highlighter and the stroke eraser, and the pen's gestures (hold
// to make a shape, scribble to erase). Commands, geometry, the pressure simulation, the hit tests,
// the recognisers and rendering run without a DOM; the tools and the live layer are the editor's.

export {
  addInk,
  eraseInk,
  HIGHLIGHT_OPACITY,
  type InkKind,
  type InkStroke,
  inkTarget,
} from './commands';
export { ERASER_PX, type InkElement, inkTouches, inkUnder, isInk } from './eraser';
export { PEN_SHAPE, penOutline, penPath } from './outline';
export { HOLD_MS, HOLD_PX, type PenOutcome } from './pen-gesture';
export { PressureFilter, START_PRESSURE, speedPressure } from './pressure';
export { type RecognisedShape, recogniseShape } from './recognise';
export { renderHighlight, renderStroke } from './render';
export { isScribble, SCRIBBLE_TURNS, scribbledInk } from './scribble';
export { addInkShape, inkShapeElement } from './shape';
