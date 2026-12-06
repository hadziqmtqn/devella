// The panel's sections for a page (paper template and colour, paper size and orientation) and for
// the canvas (background pattern and colour, and the editor's theme), as the prototype's. Paper texture and the cover's
// colour and pattern come with the notebook templates (#79). Pure.

import type { Editor } from '../../../api';
import type { Translate } from '../../../i18n';
import type { CanvasTemplate, Document, Sheet } from '../../../model';
import {
  CANVAS_COLORS,
  type Orientation,
  PAPER_COLORS,
  PAPER_SIZES_MM,
  type PaperSizeName,
  sheetSize,
} from '../../../pages';
import type { Frozen } from '../../../store';
import type { ThemeSetting } from '../../../theme';
import { colorName as swatchName } from '../../bubble/contents/chips';
import type { BarButton } from '../../bubble/model';
import { colorChoices, templateChoices } from '../../context-menu/items/paper';
import { type PanelRow, type PanelSection, section, textChoices } from '../model';

const BASIC: ReadonlySet<string> = new Set(['blank', 'lined', 'grid', 'dot']);

function swatches(
  id: string,
  label: string,
  options: readonly { value: string | null; label: string }[],
  current: string | null,
  apply: (color: string | null) => void,
): PanelRow {
  const same = (a: string | null) => (a ?? '').toLowerCase() === (current ?? '').toLowerCase();
  const entries: BarButton[] = options.map((o) => ({
    kind: 'button',
    id: `${id}-${o.value ?? 'default'}`,
    label: o.label,
    face: { color: o.value ?? 'auto' },
    pressed: same(o.value),
    run: () => apply(o.value),
  }));
  return { id, label, entries };
}

export function pageSections(editor: Editor, t: Translate, sheet: Frozen<Sheet>): PanelSection[] {
  const template = sheet.paper.template;
  const paper = (change: Parameters<Editor['setSheetPaper']>[1]) =>
    editor.setSheetPaper(sheet.id, change);
  const { size, orientation } = sheetSize(sheet);
  const sizes = Object.keys(PAPER_SIZES_MM) as PaperSizeName[];
  const rows: PanelRow[] = [
    textChoices<CanvasTemplate>(
      'paper-template',
      t('panel.paperTemplate'),
      templateChoices(t).map((c) => [c.value, c.label] as const),
      BASIC.has(template) ? (template as CanvasTemplate) : undefined,
      (value) => paper({ template: value }),
    ),
    swatches(
      'paper-color',
      t('panel.paperColor'),
      colorChoices(t, PAPER_COLORS),
      sheet.paper.color,
      (color) => color && paper({ color }),
    ),
    textChoices<PaperSizeName>(
      'paper-size',
      t('panel.paperSize'),
      sizes.map((name) => [name, t(`pages.paper.${name}`)] as const),
      size === 'custom' ? undefined : (size as PaperSizeName),
      (value) => editor.setSheetSize(sheet.id, { size: value }),
    ),
  ];
  if (size !== 'square') {
    rows.push(
      textChoices<Orientation>(
        'orientation',
        t('panel.orientation'),
        (['portrait', 'landscape'] as const).map((o) => [o, t(`pages.orientation.${o}`)] as const),
        orientation,
        (value) => editor.setSheetSize(sheet.id, { orientation: value }),
      ),
    );
  }
  return section('page', rows);
}

export function canvasSections(
  editor: Editor,
  t: Translate,
  doc: Frozen<Document>,
  chooseTheme: (theme: ThemeSetting) => void,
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
  ]);
}
