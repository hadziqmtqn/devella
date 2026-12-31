// Export on the editor: `export()` makes the PNG, JPG, PDF or ZIP file, `copyImage()` puts a PNG on
// the clipboard, and `measureExport()` / `getExportScope()` tell a dialog what an export would
// cover. The steps live in their own modules: start.ts (what is asked for, and the wait for it),
// scope.ts (what is drawn), draw.ts (a page or other frame of it), document.ts (the SVG), fonts.ts
// (fonts embedded in it), raster.ts (pixels; the one browser-only step), pdf.ts, zip.ts and names.ts
// (file names).

import type { EditorClipboard } from '../clipboard/host';
import type { Tone } from '../color';
import { type FontSource, resolveFonts } from '../fonts';
import type { Translate } from '../i18n';
import type { ExportPictures } from '../image/export';
import { visibleWorld } from '../input/viewport';
import type { Box } from '../model/geometry';
import { pageOrder } from '../pages';
import { toSvgString } from '../render/svg';
import { themeTone } from '../render/theme';
import type { DocumentStore } from '../store';
import { resetTextLayouts } from '../text/layout';
import type { ExportBackground } from './document';
import { exportDrawer } from './draw';
import { type ExportFormat, exportFileName, zipEntryName } from './names';
import { PX_TO_PT, writePdf } from './pdf';
import type { RasterType } from './raster';
import { defaultScope, type ExportFrame, type ExportScope, resolveScope } from './scope';
import { exportStarter } from './start';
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

export function createExportCommands(host: ExportHost): ExportCommands {
  const win = host.win;
  const { asked, start } = exportStarter(host);
  const { svgOf, picture } = exportDrawer(host);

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
      const request = asked(options);
      const { scope } = request;
      const frames = resolveScope(host.store.document, request);
      const first = frames[0];
      if (!first) return null;
      const sheet = first.sheet?.id ?? request.sheet;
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
