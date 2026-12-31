// How an export starts: what it is of, settled when it is asked for, and the wait for all it draws.
// Another document may be loaded at each `await` here and while the export is drawn, so nothing after
// the first one asks the editor what it shows. Runs without a DOM.

import type { Tone } from '../color';
import { assetIdsOf, type PictureUrls } from '../image/export';
import type { Document } from '../model';
import type { Frozen } from '../store';
import type { ExportHost, ExportOptions, ExportPreviewOptions } from './api';
import type { ExportBackground } from './document';
import { holdDocument } from './held';
import type { ExportFormat } from './names';
import {
  defaultScope,
  type ExportFrame,
  frameElements,
  resolveScope,
  type ScopeRequest,
} from './scope';

/** An export that can be drawn. */
export interface Drawing {
  doc: Frozen<Document>;
  frames: ExportFrame[];
  background: ExportBackground;
  theme: Tone;
  /** Its pictures, whose files are there or not to be had. */
  pictures: PictureUrls | undefined;
}

/** What an export was asked for, with the defaults filled in. */
export interface AskedExport extends Omit<ScopeRequest, 'sheet'> {
  sheet: string | undefined;
  format: ExportFormat;
  background: ExportBackground;
}

export interface ExportStarter {
  /** What `options` ask for now. */
  asked(options?: ExportOptions): AskedExport;
  /**
   * Starts an export, and waits for what it draws. At most `most` frames are drawn: it does not wait
   * for the pictures of the others.
   */
  start(options?: ExportPreviewOptions, most?: number): Promise<AskedExport & { drawing: Drawing }>;
}

export function exportStarter(host: ExportHost): ExportStarter {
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
      await host.win?.document.fonts?.ready;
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

  return { asked: (options) => request(host.store.document, look(), options), start };
}
