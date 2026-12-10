// The panel's sections for a page (paper template and colour, or a cover's colour and pattern;
// paper texture, size with its full name and size in mm, orientation, and the hint) and for the
// canvas (background pattern and colour, the editor's theme, and the hint), as the prototype's.
// Pure.

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import type { CanvasTemplate, Document, PaperTemplate, Sheet } from '../../../model';
import {
  CANVAS_COLORS,
  type CoverPattern,
  isCover,
  type Orientation,
  PAPER_COLORS,
  PAPER_SIZES_MM,
  type PaperSizeName,
  sheetSize,
} from '../../../pages';
import type { Frozen } from '../../../store';
import type { ThemeSetting } from '../../../theme';
import { colorName as swatchName } from '../../bubble/contents/chips';
import {
  colorChoices,
  coverColorChoices,
  coverPatternChoices,
  type PaperTexture,
  pageTemplateChoices,
  templateChoices,
} from '../../context-menu/items/paper';
import { hintRow, type PanelRow, type PanelSection, section, textChoices } from '../model';
import { type PaletteContext, paletteRow } from '../palette/row';
import { choiceRow } from '../rows/common';

// The paper sizes' short names where they differ from the full one (the prototype's).
const SHORT: Partial<Record<PaperSizeName, string>> = {
  folio: 'panel.paperShort.folio',
  square: 'panel.paperShort.square',
};

// A palette row of named colours; null is Automatic (the canvas's).
function swatches(
  palette: PaletteContext,
  id: string,
  label: string,
  options: readonly { value: string | null; label: string }[],
  current: string | null,
  apply: (color: string | null) => void,
): PanelRow {
  const names = new Map(options.map((o) => [o.value?.toLowerCase() ?? null, o.label]));
  return paletteRow(palette, {
    id,
    label,
    colors: options.map((o) => o.value),
    current,
    apply,
    shown: (color) => color ?? 'auto',
    name: (color) => names.get(color?.toLowerCase() ?? null),
  });
}

export function pageSections(
  editor: Editor,
  t: Translate,
  sheet: Frozen<Sheet>,
  palette: PaletteContext,
): PanelSection[] {
  const template = sheet.paper.template;
  const paper = (change: Parameters<Editor['setSheetPaper']>[1]) =>
    editor.setSheetPaper(sheet.id, change);
  const { size, orientation } = sheetSize(sheet);
  const sizes = Object.keys(PAPER_SIZES_MM) as PaperSizeName[];
  const rows: PanelRow[] = isCover(sheet)
    ? coverRows(editor, t, sheet, palette)
    : [
        {
          ...textChoices<PaperTemplate>(
            'paper-template',
            t('panel.paperTemplate'),
            pageTemplateChoices(t).map((c) => [c.value, c.label] as const),
            template,
            (value) => paper({ template: value }),
          ),
          grid: true,
        },
        swatches(
          palette,
          'paper-color',
          t('panel.paperColor'),
          colorChoices(t, PAPER_COLORS),
          sheet.paper.color,
          (color) => color && paper({ color }),
        ),
      ];
  rows.push(
    choiceRow<PaperTexture>(
      'paper-texture',
      t('panel.texture'),
      (['smooth', 'grain'] as const).map((value) => ({
        value,
        label: t(`panel.texture.${value}Tip`),
        face: { text: t(`panel.texture.${value}`) },
      })),
      sheet.paper.texture === 'grain' ? 'grain' : 'smooth',
      (value) => paper({ texture: value === 'grain' ? 'grain' : null }),
    ),
    {
      ...choiceRow<PaperSizeName>(
        'paper-size',
        t('panel.paperSize'),
        sizes.map((name) => {
          const [width, height] = PAPER_SIZES_MM[name];
          const full = t(`pages.paper.${name}`);
          return {
            value: name,
            label: t('panel.paperSizeTip', { name: full, width, height }),
            face: { text: SHORT[name] ? t(SHORT[name]) : full },
          };
        }),
        size === 'custom' ? undefined : (size as PaperSizeName),
        (value) => editor.setSheetSize(sheet.id, { size: value }),
      ),
      grid: true,
    },
  );
  if (size !== 'square') {
    rows.push(
      choiceRow<Orientation>(
        'orientation',
        t('panel.orientation'),
        (['portrait', 'landscape'] as const).map((o) => ({
          value: o,
          label: t(`pages.orientation.${o}`),
          face: { icon: o, text: t(`pages.orientation.${o}`) },
        })),
        orientation,
        (value) => editor.setSheetSize(sheet.id, { orientation: value }),
      ),
    );
  }
  rows.push(hintRow('page-hint', t('panel.pageHint')));
  return section('page', rows);
}

// A cover's colour and pattern, in place of the paper's template and colour.
function coverRows(
  editor: Editor,
  t: Translate,
  sheet: Frozen<Sheet>,
  palette: PaletteContext,
): PanelRow[] {
  return [
    swatches(
      palette,
      'cover-color',
      t('panel.coverColor'),
      coverColorChoices(t),
      sheet.cover?.color ?? null,
      (color) => color && editor.setSheetCover(sheet.id, { color }),
    ),
    textChoices<CoverPattern>(
      'cover-pattern',
      t('panel.coverPattern'),
      coverPatternChoices(t).map((c) => [c.value, c.label] as const),
      sheet.cover?.pattern,
      (pattern) => editor.setSheetCover(sheet.id, { pattern }),
    ),
  ];
}

export function canvasSections(
  editor: Editor,
  t: Translate,
  doc: Frozen<Document>,
  chooseTheme: (theme: ThemeSetting) => void,
  palette: PaletteContext,
): PanelSection[] {
  return section('canvas', [
    textChoices<CanvasTemplate>(
      'canvas-template',
      t('panel.canvasTemplate'),
      templateChoices(t).map((c) => [c.value, c.label] as const),
      doc.canvas.template,
      (template) => editor.setCanvas({ template }),
    ),
    swatches(
      palette,
      'canvas-color',
      t('panel.canvasColor'),
      [{ value: null, label: swatchName(t, 'auto') }, ...colorChoices(t, CANVAS_COLORS)],
      doc.canvas.color,
      (color) => editor.setCanvas({ color }),
    ),
    // Not part of the document: the theme of the canvas and this UI, kept in the browser.
    textChoices<ThemeSetting>(
      'theme',
      t('panel.theme'),
      [
        ['system', t('panel.themeSystem')],
        ['light', t('panel.themeLight')],
        ['dark', t('panel.themeDark')],
      ],
      editor.getTheme(),
      chooseTheme,
    ),
    hintRow('canvas-hint', t('panel.canvasHint')),
  ]);
}
