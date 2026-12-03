// The layer of elements outside a sheet: its automatic ink and its palette follow the canvas
// colour, or the theme when the canvas has none. On a dark canvas loose elements are drawn in
// derived tones (color/palette.ts). The theme is read back from the editor's stylesheet and
// watched (render/theme.ts); when it turns the canvas dark or light, `changed` is called so the
// view redraws loose elements. Browser only, like the view.

import { AS_CHOSEN, type Palette, type Tone } from '../color';
import type { Document } from '../model';
import type { Frozen } from '../store';
import { canvasInk, loosePalette } from './scene';
import { themeTone, watchTheme } from './theme';

type Canvas = Document['canvas'];

export class LooseLayer {
  readonly #svg: SVGSVGElement;
  readonly #node: SVGElement;
  readonly #changed: () => void;
  readonly #unwatch: () => void;
  #canvas: Frozen<Canvas> | null = null;
  #ink: string | undefined;
  #palette: Palette = AS_CHOSEN;
  // The tone the theme gives the desk, read when a canvas without a colour first needs it and
  // again after the theme changes; null until then, or while it cannot be read.
  #theme: Tone | null = null;

  /** Keeps `node`, the loose layer of the scene in `svg`, in step with the canvas. */
  constructor(svg: SVGSVGElement, node: SVGElement, changed: () => void) {
    this.#svg = svg;
    this.#node = node;
    this.#changed = changed;
    // Read back by the text editor (the ink of a loose block being typed) and by tests.
    node.setAttribute('data-tone', 'light');
    this.#unwatch = watchTheme(svg, () => this.#themeChanged());
  }

  /** The colours loose elements are drawn in: as chosen, or derived tones on a dark canvas. */
  get palette(): Palette {
    return this.#palette;
  }

  /** The canvas settings of the document being drawn. */
  setCanvas(canvas: Frozen<Canvas>): void {
    this.#canvas = canvas;
    const ink = canvasInk(canvas);
    if (ink !== this.#ink) {
      this.#ink = ink;
      if (ink === undefined) this.#node.removeAttribute('style');
      else this.#node.setAttribute('style', ink);
    }
    this.#pick(canvas);
  }

  destroy(): void {
    this.#unwatch();
  }

  // Picks the palette for `canvas`; true when it changed.
  #pick(canvas: Frozen<Canvas>): boolean {
    if (canvas.color === null && this.#theme === null) this.#theme = themeTone(this.#svg);
    const palette = loosePalette(canvas, this.#theme ?? 'light');
    if (palette === this.#palette) return false;
    this.#palette = palette;
    this.#node.setAttribute('data-tone', palette.dark ? 'dark' : 'light');
    return true;
  }

  // The system theme or the canvas's `data-theme` changed: a canvas without a colour of its own
  // may have turned dark or light.
  #themeChanged(): void {
    this.#theme = null;
    if (this.#canvas && this.#pick(this.#canvas)) this.#changed();
  }
}
