// Freehand ink (M4): the pen, the highlighter and the stroke eraser. Commands, geometry, the
// pressure simulation, the eraser's hit test and rendering run without a DOM; the tools and the
// live layer are the editor's.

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
export { PressureFilter, START_PRESSURE, speedPressure } from './pressure';
export { renderHighlight, renderStroke } from './render';
