// Export on the editor: `export()` makes the PNG, JPG, PDF or ZIP file, `copyImage()` puts a PNG on
// the clipboard, and `measureExport()` / `getExportScope()` tell a dialog what an export would
// cover. The steps live in their own modules: scope.ts (what is drawn), document.ts (the SVG),
// fonts.ts (fonts embedded in it), raster.ts (pixels; the one browser-only step), pdf.ts, zip.ts
// and names.ts (file names).

import type { EditorClipboard } from '../clipboard/host';
import type { Tone } from '../color';
import { type FontSource, resolveFonts } from '../fonts';
import type { Translate } from '../i18n';
import { assetIdsOf, type ExportPictures, type PictureUrls } from '../image/export';
import { visibleWorld } from '../input/viewport';
import type { Document } from '../model';
import type { Box } from '../model/geometry';
import { pageOrder } from '../pages';
import { h, type SvgNode, toSvgString } from '../render/svg';
import { themeTone } from '../render/theme';
import type { DocumentStore, Frozen } from '../store';
import { resetTextLayouts } from '../text/layout';
import { type ExportBackground, renderExportSvg } from './document';
import { FontEmbedder, type FontFetch, fontsFor } from './fonts';
import { holdDocument } from './held';
import { type ExportFormat, exportFileName, zipEntryName } from './names';
import { PX_TO_PT, writePdf } from './pdf';
import { fitScale, type RasterType, rasterize } from './raster';
import {
  defaultScope,
  type ExportFrame,
  type ExportScope,
  frameElements,
  resolveScope,
} from './scope';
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
   * missing at once, rather than being waited for once more. So does one that is not at hand yet
   * when another document is loaded.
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

/**
 * Export commands on the editor. Each export is of the document there is when it is asked for, also
 * when another one is loaded before it is done.
 */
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
  /** The pictures of the document there is now, for an export (or `preview`) that starts to embed. */
  images?(preview: boolean): ExportPictures;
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

  /** What the user has selected and in view, which says what an export is of by default. */
  const look = () => ({ selection: host.selection(), visible: host.visible() });

  // What `options` ask for in `doc`, by what the user had selected and in view.
  const request = (
    doc: Frozen<Document>,
    { selection, visible }: ReturnType<typeof look>,
    options: ExportOptions = {},
  ) => {
    const scope = options.scope ?? defaultScope(doc, selection, visible).scope;
    const sheet =
      scope === 'page' ? (options.sheet ?? defaultScope(doc, [], visible).sheet) : undefined;
    const format = options.format ?? 'png';
    const background: ExportBackground =
      options.background === 'transparent' && format !== 'png'
        ? 'paper'
        : (options.background ?? (format === 'png' ? 'transparent' : 'paper'));
    return { scope, sheet, ids: options.ids ?? selection, format, background };
  };

  /** An export that can be drawn. */
  interface Drawing {
    doc: Frozen<Document>;
    frames: ExportFrame[];
    background: ExportBackground;
    theme: Tone;
    /** Its pictures, whose files are there or not to be had. */
    pictures: PictureUrls | undefined;
  }

  // Starts an export, and waits for what it draws. Another document may be loaded at each `await`,
  // here and while it is drawn, so nothing after the first one asks the editor what it shows. At most
  // `most` frames are drawn: it does not wait for the pictures of the others.
  const start = async (options: ExportPreviewOptions = {}, most?: number) => {
    host.commit();
    const looked = look();
    const theme = host.theme();
    const images = host.images?.(options.preview ?? false);
    const held = holdDocument(host.store);
    try {
      // Pictures still being imported land first, so the export shows them (#37).
      await host.store.idle();
      // Text is laid out with the page's fonts: let any still loading finish first.
      await win?.document.fonts?.ready;
      const doc = held.document;
      const asked = request(doc, looked, options);
      const frames = resolveScope(doc, asked).slice(0, most);
      // Asked for once, for all frames: a server that does not answer would otherwise be waited for
      // on every page.
      const shown = frames.flatMap((frame) => frameElements(doc, frame));
      const pictures = await images?.find(doc, assetIdsOf(shown));
      const drawing: Drawing = { doc, frames, background: asked.background, theme, pictures };
      return { ...asked, drawing };
    } finally {
      held.release();
      images?.end();
    }
  };

  // One frame as an SVG node, its fonts embedded.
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

  const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

  const commands: ExportCommands = {
    async export(options = {}) {
      const { scope, format, drawing } = await start(options);
      const { doc, frames } = drawing;
      if (frames.length === 0) throw new Error('export: nothing to export');
      const title = doc.title;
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
          const raster = await picture(drawing, frame, 'image/jpeg', scale);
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
        const raster = await picture(drawing, first, type, scale);
        return new File([raster.blob], name(), { type });
      }
      const entries = [];
      for (const frame of frames) {
        const raster = await picture(drawing, frame, type, scale);
        const sheet = frame.sheet;
        entries.push({
          name: sheet ? zipEntryName(sheet, indexOf(sheet.id), format, host.t) : name(),
          data: await bytesOf(raster.blob),
        });
      }
      return new File([writeZip(entries) as BlobPart], name(true), { type: 'application/zip' });
    },

    async exportSvg(options = {}) {
      const { drawing } = await start(options);
      const scale = options.scale ?? 1;
      return Promise.all(
        drawing.frames.map(async (frame) => toSvgString(await svgOf(drawing, frame, scale))),
      );
    },

    measureExport(options = {}) {
      const doc = host.store.document;
      const asked = request(doc, look(), options);
      const { scope } = asked;
      const frames = resolveScope(doc, asked);
      const first = frames[0];
      if (!first) return null;
      const sheet = first.sheet?.id ?? asked.sheet;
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
        const { drawing } = await start({ ...options, format: 'png' }, 1);
        const frame = drawing.frames[0];
        if (!frame) throw new Error('export: nothing to copy');
        const scale = options.scale ?? DEFAULT_SCALE;
        const raster = await picture(drawing, frame, 'image/png', scale);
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
  /** Pictures' files (see `ExportHost.images`). */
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
