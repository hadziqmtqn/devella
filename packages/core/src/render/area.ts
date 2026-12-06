// Viewport culling: which part of the world the scene keeps in the DOM.

import { visibleWorld } from '../input/viewport';
import type { Document } from '../model';
import { type Box, coversBox } from '../model/geometry';
import type { Frozen } from '../store';

/**
 * What part of the world to keep in the DOM: the screen plus half a screen each side. `current`
 * is kept while a quarter screen of it is left on every side and it is not much larger than the
 * screen (after zooming in). Moving it in quarter-screen steps keeps each step's new nodes few.
 * Null (everything) while the canvas size is not known.
 */
export function domArea(
  viewport: Frozen<Document['viewport']>,
  size: { width: number; height: number } | null,
  current: Box | null,
): Box | null {
  if (!size) return null;
  const screen = visibleWorld(viewport, size.width, size.height);
  if (current && current.width <= screen.width * 3) {
    const [dx, dy] = [screen.width / 4, screen.height / 4];
    const inner = {
      x: current.x + dx,
      y: current.y + dy,
      width: current.width - 2 * dx,
      height: current.height - 2 * dy,
    };
    if (coversBox(inner, screen)) return current;
  }
  return {
    x: screen.x - screen.width / 2,
    y: screen.y - screen.height / 2,
    width: screen.width * 2,
    height: screen.height * 2,
  };
}
