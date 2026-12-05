// Export file names (spec, Ekspor, impor, dan lisensi): the document's title, then the scope, as
// `project-plan-page-1.png`, `project-plan-selection.png` or `project-plan-all-pages.pdf`; all
// pages as PNG or JPG come as one `.zip` whose pictures are numbered with their page's name
// (`01-page-1.png`). The scope words are UI text, so they follow the editor's language.

import type { Translate } from '../i18n';
import type { Sheet } from '../model';
import type { Frozen } from '../store';
import type { ExportScope } from './scope';

export type ExportFormat = 'png' | 'jpg' | 'pdf';

/** Lower case ASCII words joined by `-`: accents dropped, everything else a separator. */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

/** A page's part of a file name: its name, or `page-3` when that has no letters to keep. */
export function pageSlug(sheet: Frozen<Sheet> | undefined, index: number, t: Translate): string {
  return slugify(sheet?.name ?? '') || slugify(t('export.file.page', { number: index + 1 }));
}

export interface FileNameRequest {
  title: string;
  scope: ExportScope;
  format: ExportFormat;
  /** For `page`: the page and its place in page order. */
  sheet?: Frozen<Sheet>;
  index?: number;
  /** Several pictures in one ZIP. */
  zip?: boolean;
}

/** The exported file's name. */
export function exportFileName(request: FileNameRequest, t: Translate): string {
  const title = slugify(request.title) || slugify(t('document.untitled')) || 'devella';
  let scope: string;
  if (request.scope === 'page') scope = pageSlug(request.sheet, request.index ?? 0, t);
  else if (request.scope === 'pages') scope = slugify(t('export.file.allPages'));
  else if (request.scope === 'selection') scope = slugify(t('export.file.selection'));
  else scope = slugify(t('export.file.canvas'));
  const ext = request.zip ? 'zip' : request.format;
  return `${[title, scope].filter(Boolean).join('-')}.${ext}`;
}

/** A picture's name inside the ZIP: its page number, two digits at least, and the page's name. */
export function zipEntryName(
  sheet: Frozen<Sheet>,
  index: number,
  format: Exclude<ExportFormat, 'pdf'>,
  t: Translate,
): string {
  return `${String(index + 1).padStart(2, '0')}-${pageSlug(sheet, index, t)}.${format}`;
}
