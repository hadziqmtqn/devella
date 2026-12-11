// Washi tape in the document: Draft functions, so each runs inside one store change (one undo
// step). A strip belongs to the sheet its first end is on (clipped to the paper, as ink is), or to
// the canvas. Its x, y is the first end; its points are the two ends relative to it, rounded to
// hundredths, the first always [0, 0].

import type { DrawingSettings } from '../drawing/settings';
import { inkTarget } from '../ink/commands';
import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { TapeElement } from '../model/types';
import { maxZ } from '../selection/duplicate';
import type { Draft } from '../store';

/** What a click lays (prototype): a piece this long, centred on the click, its right end this
 * much higher than its left. */
export const TAPE_CLICK_LENGTH = 140;
export const TAPE_CLICK_TILT = 10;

const round = (v: number) => Math.round(v * 100) / 100;

/** A seed for the torn ends and the grain, so one strip always looks the same. */
export function tapeSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/**
 * Adds a strip of tape from world point `from` to `to` in `settings` (colour, width, pattern,
 * recall cover). Returns its id.
 */
export function addTape(
  draft: Draft,
  from: Point,
  to: Point,
  settings: Readonly<DrawingSettings>,
  seed: number = tapeSeed(),
): string {
  const doc = draft.document;
  const { sheet, origin } = inkTarget(doc, from);
  const parentId = sheet?.id ?? null;
  const el: TapeElement = {
    id: newId('el'),
    type: 'tape',
    parentId,
    x: round(from.x - origin.x),
    y: round(from.y - origin.y),
    rotation: 0,
    z: maxZ(doc.elements, parentId) + 1,
    locked: false,
    color: settings.color,
    size: settings.size,
    pattern: settings.pattern ?? 'plain',
    seed,
    points: [
      [0, 0],
      [round(to.x - from.x), round(to.y - from.y)],
    ],
  };
  if (settings.cover) el.cover = true;
  draft.addElement(el);
  return el.id;
}

/** Moves the second end of strip `id` to world point `to` (a strip being laid). */
export function stretchTape(draft: Draft, id: string, from: Point, to: Point): void {
  draft.updateElement(id, (el) => {
    if (el.type !== 'tape') return;
    el.points = [
      [0, 0],
      [round(to.x - from.x), round(to.y - from.y)],
    ];
  });
}
