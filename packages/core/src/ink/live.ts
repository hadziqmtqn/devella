// The stroke being drawn, in the view's active layer (spec, "Performa": "Lapisan aktif terpisah"):
// it grows there, at most once a frame, while the scene is left alone; it enters the document only
// when the pointer is let go. It is drawn as the finished stroke will be: on its sheet, clipped to
// the paper and in the paper's ink, or loose on the canvas in the canvas's colours. Browser only.

import { AS_CHOSEN } from '../color';
import type { Document, HighlightElement, ShapeElement, StrokeElement } from '../model/types';
import { sheetOrigins } from '../pages';
import { FrameLoop } from '../render/frames';
import { canvasInk, paperColor, sheetClipId } from '../render/scene';
import { h, num, toDom } from '../render/svg';
import { inkOn, inkStyle } from '../render/text';
import type { SceneView } from '../render/view';
import { renderShape } from '../shapes/render';
import type { Frozen } from '../store';
import { renderLiveInk } from './render';

/**
 * A stroke being drawn, or the shape a held pen stroke became: as an element of sheet `sheetId`
 * (null: the canvas), in its coordinates.
 */
export interface LiveStroke {
  element: Frozen<StrokeElement> | Frozen<HighlightElement> | Frozen<ShapeElement>;
  sheetId: string | null;
}

/** What the drawing tools show while a stroke is drawn. */
export interface LiveInkView {
  /** Shows the stroke `make` returns, asked for on the next frame (not on every pointer move). */
  show(make: () => LiveStroke): void;
  /** Takes the stroke away on the next frame, the one that draws it into the scene. */
  clear(): void;
}

export class LiveInk implements LiveInkView {
  readonly #view: SceneView;
  readonly #document: () => Frozen<Document>;
  readonly #frames: FrameLoop;
  #make: (() => LiveStroke) | null = null;

  constructor(view: SceneView, document: () => Frozen<Document>) {
    this.#view = view;
    this.#document = document;
    const win = view.active.ownerDocument.defaultView;
    this.#frames = new FrameLoop(win, { draw: () => this.#draw(), drawn: () => {} });
  }

  show(make: () => LiveStroke): void {
    this.#make = make;
    this.#frames.request(true);
  }

  clear(): void {
    this.#make = null;
    this.#frames.request(true);
  }

  destroy(): void {
    this.#frames.cancel();
    this.#view.active.replaceChildren();
  }

  #draw(): boolean {
    const layer = this.#view.active;
    const live = this.#make?.();
    if (!live) {
      layer.replaceChildren();
      return false;
    }
    const doc = this.#document();
    const sheet = live.sheetId === null ? undefined : doc.sheets.find((s) => s.id === live.sheetId);
    const at = sheet && (sheetOrigins(doc).get(sheet.id) ?? sheet);
    const palette = sheet ? AS_CHOSEN : this.#view.loosePalette;
    const node = h('g', { transform: at && `translate(${num(at.x)} ${num(at.y)})` }, [
      h(
        'g',
        {
          'clip-path': sheet && `url(#${sheetClipId(this.#view.idPrefix, sheet.id)})`,
          style: sheet ? inkStyle(inkOn(paperColor(sheet))) : canvasInk(doc.canvas),
        },
        [
          live.element.type === 'shape'
            ? renderShape(live.element, undefined, palette)
            : renderLiveInk(live.element, palette),
        ],
      ),
    ]);
    layer.replaceChildren(toDom(node, layer.ownerDocument));
    return false;
  }
}
