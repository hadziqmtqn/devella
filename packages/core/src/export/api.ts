// Export on the editor: `export()` makes the PNG, JPG, PDF or ZIP file, `copyImage()` puts a PNG on
// the clipboard, and `measureExport()` / `getExportScope()` tell a dialog what an export would
// cover. The steps live in their own modules: scope.ts (what is drawn), document.ts (the SVG),
// fonts.ts (fonts embedded in it), raster.ts (pixels; the one browser-only step), pdf.ts, zip.ts
// and names.ts (file names).

import type { EditorClipboard } from '../clipboard/host';
import type { Tone } from '../color';
import { type FontSource, resolveFonts } from '../fonts';
import type { Translate } from '../i18n';
import { assetIdsOf } from '../image/export';
import type { ImageSources } from '../image/sources';
import { visibleWorld } from '../input/viewport';
import type { Box } from '../model/geometry';
import { pageOrder } from '../pages';
import { h, type SvgNode, toSvgString } from '../render/svg';
import { themeTone } from '../render/theme';
import type { DocumentStore } from '../store';
import { resetTextLayouts } from '../text/layout';
import { type ExportBackground, renderExportSvg } from './document';
import { FontEmbedder, type FontFetch, fontsFor } from './fonts';
import { type ExportFormat, exportFileName, zipEntryName } from './names';
import { PX_TO_PT, writePdf } from './pdf';
import { fitScale, type RasterType, rasterize } from './raster';
import { defaultScope, type ExportFrame, type ExportScope, resolveScope } from './scope';
import { writeZip } from './zip';

export interface ExportOptions {
  /** Default: the selection when there is one, else the page most in view (`getExportScope`). */
  scope?: ExportScope;
  /** For `page`: the page's id. Default: the page most in view. */
  sheet?: string;
  /** For `selection`: the blocks. Default: the selection. */
  ids?: readonly string[];
  /** Default `png`. */
  format?: ExportFormat;
  /**
   * Pixels per px of the document: 1, 2 or 3 in the dialog. Default 2, and 3 for PDF pages.
   * Lowered on its own for a picture past the browser's canvas limits.
   */
  scale?: number;
  /**
   * For `selection`: what is behind the blocks. Default transparent for PNG; JPG and PDF have no
   * transparency, so they take `paper` instead.
   */
  background?: ExportBackground;
}

export interface ExportPreviewOptions extends ExportOptions {
  /**
   * For a preview made again and again: a picture whose store failed to give it moments ago shows as
   * missing at once, rather than being waited for once more.
   */
  preview?: boolean;
}

/** What an export covers: the scope it resolves to, how many pictures, and the first one's size. */
export interface ExportMeasure {
  scope: ExportScope;
  /** For `page`: the page. */
  sheet?: string;
  /** Pictures: pages for `pages`, else 1. */
  pages: number;
  /** The first picture's size in px of the document (before `scale`). */
  width: number;
  height: number;
}

/** Export commands on the editor. */
export interface ExportCommands {
  /**
   * Exports as a file named after the document's title and the scope: one picture or PDF, or a
   * ZIP of pictures for all pages as PNG or JPG. Every export carries the Devella watermark at
   * the bottom-right. Rejects when there is nothing to export (an empty canvas, no pages, nothing
   * selected) or the browser cannot draw the picture.
   */
  export(options?: ExportOptions): Promise<File>;
  /**
   * The export as standalone SVG documents, one per picture, with the fonts their text uses
   * embedded: what `export` rasterises.
   */
  exportSvg(options?: ExportPreviewOptions): Promise<string[]>;
  /** What `export(options)` would cover; null when there is nothing to export. */
  measureExport(options?: ExportOptions): ExportMeasure | null;
  /** The scope an export starts with: the selection, else the page most in view, else the canvas. */
  getExportScope(): { scope: ExportScope; sheet?: string };
  /** Whether Copy as image works here: the host's clipboard can take a PNG. */
  canCopyImage(): boolean;
  /**
   * Copies the export (as PNG; for `pages`, the first page) to the clipboard. Call it in the
   * click that asks for it: Safari only allows a write there. Resolves to whether it landed.
   */
  copyImage(options?: ExportOptions): Promise<boolean>;
}

export interface ExportHost {
  store: DocumentStore;
  t: Translate;
  selection(): readonly string[];
  /** The world area on screen, for the page most in view. */
  visible(): Box | null;
  /** The tone the editor's theme gives a canvas without a colour. */
  theme(): Tone;
  /** The fonts the editor registered (bundled and the host's). */
  fonts: readonly FontSource[];
  win: Window | null;
  clipboard?: EditorClipboard;
  /** Ends typing, so the text being typed is in the document. */
  commit(): void;
  /** Forgets text laid out with a fallback font, once the real one has loaded. */
  relayout(): void;
  /** The files of pictures `assetIds`, as data URLs for the export (or its `preview`) to embed. */
  images?(assetIds: ReadonlySet<string>, preview?: boolean): Promise<ImageSources>;
}

const MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  pdf: 'application/pdf',
};
const DEFAULT_SCALE = 2;
const PDF_SCALE = 3;

let exports = 0;

export function createExportCommands(host: ExportHost): ExportCommands {
  const win = host.win;
  const fetcher: FontFetch | null = win?.fetch ? (url) => win.fetch(url) : null;
  const embedder = fetcher ? new FontEmbedder(fetcher) : null;
  const prefix = () => {
    exports += 1;
    return `dvx${exports}`;
  };

  const request = (options: ExportOptions = {}) => {
    const doc = host.store.document;
    const scope = options.scope ?? defaultScope(doc, host.selection(), host.visible()).scope;
    const sheet =
      scope === 'page' ? (options.sheet ?? defaultScope(doc, [], host.visible()).sheet) : undefined;
    const format = options.format ?? 'png';
    const background =
      options.background === 'transparent' && format !== 'png'
        ? 'paper'
        : (options.background ?? (format === 'png' ? 'transparent' : 'paper'));
    const frames = resolveScope(doc, { scope, sheet, ids: options.ids ?? host.selection() });
    return { doc, scope, sheet: frames[0]?.sheet?.id ?? sheet, format, background, frames };
  };

  /** The pictures `assetIds`, for one export. */
  type Pictures = (assetIds: ReadonlySet<string>) => Promise<ImageSources | undefined>;

  // Pictures for the frames of one export: a file that was not to be had for one of them is not
  // asked for again for the next. A server that does not answer would be waited for on every page.
  const picturesOnce = (preview = false): Pictures => {
    const lost = new Set<string>();
    return async (assetIds) => {
      const wanted = new Set([...assetIds].filter((id) => !lost.has(id)));
      const images = await host.images?.(wanted, preview);
      for (const id of assetIds) if (!images?.href(id)) lost.add(id);
      return images;
    };
  };

  // One frame as an SVG node, its fonts embedded.
  const svgOf = async (
    frame: ExportFrame,
    scale: number,
    background: ExportBackground,
    pictures: Pictures,
  ): Promise<SvgNode> => {
    const doc = host.store.document;
    const shown = frame.elements ?? doc.elements;
    const images = await pictures(assetIdsOf(shown));
    const render = () =>
      renderExportSvg(host.store.document, frame, {
        background,
        theme: host.theme(),
        scale,
        t: host.t,
        idPrefix: prefix(),
        images,
      });
    let node = render();
    // A font nothing on screen has asked for yet is not loaded, and text was laid out with a
    // fallback: load it, let the editor lay text out again (it does when fonts finish loading),
    // and draw once more.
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

  const ready = async () => {
    host.commit();
    // Pictures still being imported land first, so the export shows them (#37); their files are
    // then loaded as data URLs before anything is drawn (`images`).
    await host.store.idle();
    // Text is laid out with the page's fonts: let any still loading finish first.
    await win?.document.fonts?.ready;
  };

  const picture = async (
    frame: ExportFrame,
    type: RasterType,
    scale: number,
    background: ExportBackground,
    pictures: Pictures,
  ) => {
    if (!win) throw new Error('export: pictures need a browser window');
    const k = fitScale(frame.box.width, frame.box.height, scale);
    const svg = toSvgString(await svgOf(frame, k, background, pictures));
    return rasterize(win, svg, {
      type,
      width: frame.box.width * k,
      height: frame.box.height * k,
    });
  };

  const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

  const commands: ExportCommands = {
    async export(options = {}) {
      await ready();
      const { doc, scope, format, background, frames } = request(options);
      if (frames.length === 0) throw new Error('export: nothing to export');
      const title = doc.title;
      const pictures = picturesOnce();
      const order = pageOrder(doc);
      const indexOf = (id?: string) =>
        Math.max(
          0,
          order.findIndex((s) => s.id === id),
        );
      const first = frames[0] as ExportFrame;
      const name = (zip = false) =>
        exportFileName(
          { title, scope, format, sheet: first.sheet, index: indexOf(first.sheet?.id), zip },
          host.t,
        );

      if (format === 'pdf') {
        const scale = options.scale ?? PDF_SCALE;
        const pages = [];
        for (const frame of frames) {
          const raster = await picture(frame, 'image/jpeg', scale, background, pictures);
          pages.push({
            width: frame.box.width * PX_TO_PT,
            height: frame.box.height * PX_TO_PT,
            jpeg: await bytesOf(raster.blob),
            pixelWidth: raster.width,
            pixelHeight: raster.height,
          });
        }
        const pdf = writePdf(pages, { title });
        return new File([pdf as BlobPart], name(), { type: MIME.pdf });
      }

      const type = MIME[format] as RasterType;
      const scale = options.scale ?? DEFAULT_SCALE;
      if (frames.length === 1) {
        const raster = await picture(first, type, scale, background, pictures);
        return new File([raster.blob], name(), { type });
      }
      const entries = [];
      for (const frame of frames) {
        const raster = await picture(frame, type, scale, background, pictures);
        const sheet = frame.sheet;
        entries.push({
          name: sheet ? zipEntryName(sheet, indexOf(sheet.id), format, host.t) : name(),
          data: await bytesOf(raster.blob),
        });
      }
      return new File([writeZip(entries) as BlobPart], name(true), { type: 'application/zip' });
    },

    async exportSvg(options = {}) {
      await ready();
      const { background, frames } = request(options);
      const scale = options.scale ?? 1;
      const pictures = picturesOnce(options.preview);
      return Promise.all(
        frames.map(async (frame) => toSvgString(await svgOf(frame, scale, background, pictures))),
      );
    },

    measureExport(options = {}) {
      const { scope, sheet, frames } = request(options);
      const first = frames[0];
      if (!first) return null;
      const measure: ExportMeasure = {
        scope,
        pages: frames.length,
        width: first.box.width,
        height: first.box.height,
      };
      if (sheet !== undefined && scope === 'page') measure.sheet = sheet;
      return measure;
    },

    getExportScope() {
      return defaultScope(host.store.document, host.selection(), host.visible());
    },

    canCopyImage() {
      const clipboard = host.clipboard;
      return !!(win && clipboard?.writeImage && (clipboard.canWriteImage?.() ?? true));
    },

    async copyImage(options = {}) {
      const clipboard = host.clipboard;
      if (!commands.canCopyImage() || !clipboard?.writeImage) return false;
      const png = (async () => {
        await ready();
        const { frames, background } = request({ ...options, format: 'png' });
        const frame = frames[0];
        if (!frame) throw new Error('export: nothing to copy');
        const raster = await picture(
          frame,
          'image/png',
          options.scale ?? DEFAULT_SCALE,
          background,
          picturesOnce(),
        );
        return raster.blob;
      })();
      png.catch(() => {}); // a failure is reported through writeImage
      try {
        // Asked for at once, inside the click (see EditorClipboard.writeImage).
        await clipboard.writeImage(png);
        await png;
        return true;
      } catch {
        return false;
      }
    },
  };
  return commands;
}

/** The parts of a mounted editor that export reads. */
export interface EditorExportParts {
  store: DocumentStore;
  t: Translate;
  /** The editor's canvas: its window, and the theme behind it. */
  svg: SVGSVGElement;
  selection: { readonly ids: readonly string[] };
  /** The editor's options: the fonts it registered and the host's clipboard. */
  options: { fonts?: readonly FontSource[]; clipboard?: EditorClipboard };
  /** The canvas size in CSS px, once laid out. */
  size(): { width: number; height: number } | null;
  /** The text editor: typing ends before an export. */
  editing: { commit(): void };
  /** Pictures' files as data URLs (see `ExportHost.images`). */
  images?: ExportHost['images'];
}

/** Export commands for a mounted editor, from its parts (what `createEditor` calls). */
export function editorExportCommands(parts: EditorExportParts): ExportCommands {
  const { store, svg, selection, size } = parts;
  return createExportCommands({
    store,
    t: parts.t,
    selection: () => selection.ids,
    visible: () => {
      const s = size();
      return s && visibleWorld(store.document.viewport, s.width, s.height);
    },
    theme: () => themeTone(svg) ?? 'light',
    fonts: resolveFonts(parts.options.fonts),
    win: svg.ownerDocument.defaultView,
    clipboard: parts.options.clipboard,
    commit: () => parts.editing.commit(),
    relayout: resetTextLayouts,
    images: parts.images,
  });
}
