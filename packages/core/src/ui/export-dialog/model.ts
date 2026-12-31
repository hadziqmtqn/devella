// The export dialog's choices and their rules, from the prototype: scope, format, quality (not for
// PDF) and background (selection only; transparent only for PNG). Choices that cannot apply fall
// back (no selection → this page, no pages → the canvas), and the line under the options says
// what the file will be. No DOM.

import type { ExportMeasure, ExportOptions } from '../../export/api';
import type { ExportBackground } from '../../export/document';
import type { ExportFormat } from '../../export/names';
import type { ExportScope } from '../../export/scope';
import type { Translate } from '../../i18n';

export const SCOPES: readonly ExportScope[] = ['page', 'pages', 'selection', 'canvas'];
export const FORMATS: readonly ExportFormat[] = ['png', 'jpg', 'pdf'];
export const SCALES: readonly number[] = [1, 2, 3];
export const BACKGROUNDS: readonly ExportBackground[] = ['transparent', 'paper', 'pattern'];

export interface ExportChoice {
  scope: ExportScope;
  /** With `page`: the page. */
  sheet?: string;
  /** With `selection`: the blocks, whatever is selected by the time they are exported. */
  ids?: readonly string[];
  format: ExportFormat;
  scale: number;
  background: ExportBackground;
}

/** The prototype's first choices. */
export const FIRST_CHOICE: Readonly<ExportChoice> = Object.freeze({
  scope: 'page',
  format: 'png',
  scale: 2,
  background: 'transparent',
});

/**
 * `choice` with what cannot apply replaced; `available` says which scopes have anything, `hasPage`
 * which pages there are. Without its page, it is for the one most in view.
 */
export function settle(
  choice: ExportChoice,
  available: (scope: ExportScope) => boolean,
  hasPage: (id: string) => boolean,
): ExportChoice {
  const next = { ...choice };
  if (!available(next.scope)) {
    const fallback = (['selection', 'page', 'canvas'] as const).find(
      (scope) => scope !== next.scope && scope !== 'selection' && available(scope),
    );
    next.scope = fallback ?? next.scope;
  }
  if (next.scope !== 'page' || (next.sheet && !hasPage(next.sheet))) delete next.sheet;
  if (next.background === 'transparent' && next.format !== 'png') next.background = 'paper';
  return next;
}

/** Whether the quality row shows: PDF pages are drawn at their own fixed quality. */
export const showsQuality = (choice: ExportChoice): boolean => choice.format !== 'pdf';
/** Whether the background row shows: pages and the canvas are exported as they look. */
export const showsBackground = (choice: ExportChoice): boolean => choice.scope === 'selection';
/** Whether Copy as image applies: one picture, not a set of pages. */
export const copies = (choice: ExportChoice): boolean => choice.scope !== 'pages';

/** The editor's export options for `choice`. */
export function exportOptions(choice: ExportChoice): ExportOptions {
  const options: ExportOptions = { scope: choice.scope, format: choice.format };
  if (choice.sheet) options.sheet = choice.sheet;
  if (choice.scope === 'selection' && choice.ids) options.ids = choice.ids;
  if (showsQuality(choice)) options.scale = choice.scale;
  if (showsBackground(choice)) options.background = choice.background;
  return options;
}

/** The line under the options: what the file holds, and the watermark. */
export function infoText(
  choice: ExportChoice,
  measure: ExportMeasure | null,
  t: Translate,
): string {
  if (!measure) return t('export.empty');
  let what: string;
  if (choice.format === 'pdf') {
    what =
      choice.scope === 'pages'
        ? t('export.info.pdfPages', { count: measure.pages })
        : t('export.info.pdf');
  } else if (measure.pages > 1) {
    what = t('export.info.zip', {
      count: measure.pages,
      format: t(`export.format.${choice.format}`),
    });
  } else {
    what = t('export.info.size', {
      width: Math.round(measure.width * choice.scale),
      height: Math.round(measure.height * choice.scale),
    });
  }
  return `${what} ${t('export.info.watermark')}`;
}
