// What an element's drawing depends on, so the view redraws it only when one of them changes.

import type { Palette } from '../color';
import type { Element, Sheet } from '../model';
import { elementBoxes } from '../model/geometry';
import type { Frozen } from '../store';
import { textLayoutGeneration } from '../text/layout';
import { type Detail, dependsOnDetail, dependsOnMotion } from './detail';

/**
 * Everything an element's drawing depends on: itself, its sheet, its palette (for loose elements
 * it follows the canvas's tone, so a dark canvas redraws them but not what is on sheets), blocks
 * its ends attach to, for blocks whose box is measured (text, notes, to-do lists, tables) the
 * fonts they were measured with, and for natural handwriting whether the view is moving.
 */
export function inputsOf(
  el: Frozen<Element>,
  sheet: Frozen<Sheet> | undefined,
  palette: Palette,
  elements: Map<string, Frozen<Element>>,
  detail: Detail,
  moving: boolean,
): unknown[] {
  const inputs: unknown[] = [el, sheet, palette];
  if (dependsOnDetail(el)) inputs.push(detail);
  if (dependsOnMotion(el)) inputs.push(moving);
  if (elementBoxes[el.type]) inputs.push(textLayoutGeneration());
  if (el.type === 'shape') {
    if (el.label) inputs.push(textLayoutGeneration());
    if (el.startBinding) inputs.push(elements.get(el.startBinding.elementId));
    if (el.endBinding) inputs.push(elements.get(el.endBinding.elementId));
  }
  return inputs;
}

/** Whether two input lists hold the same things. */
export const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);
