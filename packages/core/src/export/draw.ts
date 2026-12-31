// Draws one frame of an export (a page, the selection or the canvas): as an SVG that stands on its
// own, with its fonts and pictures in it, and as a picture of that.

import { assetIdsOf } from '../image/export';
import { h, type SvgNode, toSvgString } from '../render/svg';
import type { ExportHost } from './api';
import { renderExportSvg } from './document';
import { FontEmbedder, type FontFetch, fontsFor } from './fonts';
import { fitScale, type Raster, type RasterType, rasterize } from './raster';
import { type ExportFrame, frameElements } from './scope';
import type { Drawing } from './start';

export interface ExportDrawer {
  /** `frame` as an SVG node, its fonts embedded. */
  svgOf(drawing: Drawing, frame: ExportFrame, scale: number): Promise<SvgNode>;
  /** `frame` as a picture; needs a browser. */
  picture(drawing: Drawing, frame: ExportFrame, type: RasterType, scale: number): Promise<Raster>;
}

let exports = 0;

export function exportDrawer(host: ExportHost): ExportDrawer {
  const win = host.win;
  const fetcher: FontFetch | null = win?.fetch ? (url) => win.fetch(url) : null;
  const embedder = fetcher ? new FontEmbedder(fetcher) : null;
  const prefix = () => {
    exports += 1;
    return `dvx${exports}`;
  };

  const svgOf = async (drawing: Drawing, frame: ExportFrame, scale: number): Promise<SvgNode> => {
    const { doc, background, theme } = drawing;
    const images = await drawing.pictures?.(assetIdsOf(frameElements(doc, frame)));
    const render = () =>
      renderExportSvg(doc, frame, {
        ...{ background, theme, scale, images },
        t: host.t,
        idPrefix: prefix(),
      });
    let node = render();
    // A font nothing on screen has asked for yet is not loaded, and text was laid out with a
    // fallback: load it, forget those layouts (they are not in the document), and draw once more.
    if (await loadFonts(node)) node = render();
    const css = embedder ? await embedder.css(node, host.fonts) : '';
    if (css) node.children.unshift(h('style', {}, [css]));
    return node;
  };

  // Whether any font `node` uses had to be loaded first.
  const loadFonts = async (node: SvgNode): Promise<boolean> => {
    const set = win?.document.fonts;
    if (!set?.load) return false;
    const missing = fontsFor(node, host.fonts)
      .map((font) => `${font.style === 'italic' ? 'italic ' : ''}16px "${font.name.trim()}"`)
      .filter((spec) => !set.check(spec));
    if (missing.length === 0) return false;
    await Promise.all(missing.map((spec) => set.load(spec).catch(() => [])));
    await set.ready;
    host.relayout();
    return true;
  };

  const picture = async (drawing: Drawing, frame: ExportFrame, type: RasterType, scale: number) => {
    if (!win) throw new Error('export: pictures need a browser window');
    const k = fitScale(frame.box.width, frame.box.height, scale);
    const svg = toSvgString(await svgOf(drawing, frame, k));
    return rasterize(win, svg, {
      type,
      width: frame.box.width * k,
      height: frame.box.height * k,
    });
  };

  return { svgOf, picture };
}
