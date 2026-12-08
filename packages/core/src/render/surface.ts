// What lies under a point of the screen: the topmost page (its paper, or a cover's cloth) or the
// desk. The screen watermark reads its ink tone from here. No DOM: the desk's tone when it
// follows the theme is passed in.

import { type Tone, toneOfColor } from '../color';
import { screenToWorld, type Viewport } from '../input/viewport';
import type { Document, Sheet } from '../model';
import type { Point } from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { Frozen } from '../store';
import { paperColor } from './scene';

/** What is drawn under a point: a page and the colour it is filled with, or the desk. */
export type Surface =
  | { kind: 'sheet'; sheet: Frozen<Sheet>; color: string }
  | { kind: 'desk'; color: string | null };

/**
 * The surface under world point `at`. Pages are drawn in document order, so the last page that
 * contains the point is the one on top.
 */
export function surfaceAt(doc: Frozen<Document>, at: Point): Surface {
  const origins = sheetOrigins(doc);
  for (let i = doc.sheets.length - 1; i >= 0; i--) {
    const sheet = doc.sheets[i] as Frozen<Sheet>;
    const o = origins.get(sheet.id) ?? sheet;
    if (at.x >= o.x && at.x <= o.x + sheet.width && at.y >= o.y && at.y <= o.y + sheet.height) {
      return { kind: 'sheet', sheet, color: paperColor(sheet) };
    }
  }
  return { kind: 'desk', color: doc.canvas.color };
}

export interface SurfaceToneInput {
  viewport: Viewport;
  /** The screen point, in canvas px from its top-left corner. */
  screen: Point;
  /** The desk's tone: from its own colour, or the theme's when it has none. */
  deskTone: Tone;
  /** While reading, the page shown: the point takes that page's paper wherever it lands. */
  readingId?: string | null;
}

/** The tone of what is under screen point `screen`: a page's paper or cover, else the desk. */
export function surfaceToneAt(doc: Frozen<Document>, input: SurfaceToneInput): Tone {
  if (input.readingId) {
    const sheet = doc.sheets.find((s) => s.id === input.readingId);
    const tone = sheet && toneOfColor(paperColor(sheet));
    if (tone) return tone;
  }
  const surface = surfaceAt(doc, screenToWorld(input.viewport, input.screen));
  if (surface.kind === 'sheet') return toneOfColor(surface.color) ?? input.deskTone;
  return input.deskTone;
}
