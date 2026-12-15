// The empty canvas: Insert here (a new page too); Select all; Show all, Zoom to 100%; Canvas
// background and Canvas settings (the settings panel, when the UI has it). Paste here is in clipboard.ts; Export the whole canvas is in
// export.ts.

import type { CanvasTemplate } from '../../../model';
import { CANVAS_COLORS } from '../../../pages';
import { type MenuEntry, SEPARATOR } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { choices } from './common';
import { insertHere } from './insert';
import { colorChoices, templateChoices } from './paper';

export const canvasSections: readonly MenuSection[] = [
  {
    id: 'canvas-insert',
    target: 'canvas',
    band: BANDS.canvas.insert,
    items: (context) => [insertHere(context, true)],
  },
  {
    id: 'canvas-select',
    target: 'canvas',
    band: BANDS.canvas.select,
    items: ({ editor, t, doc }) => [
      {
        id: 'select-all',
        icon: 'select',
        label: t('menu.selectAll'),
        disabled: doc.elements.length === 0,
        run: () => editor.setSelection(doc.elements.map((el) => el.id)),
      },
    ],
  },
  {
    id: 'canvas-view',
    target: 'canvas',
    band: BANDS.canvas.view,
    items: ({ editor, t, doc, event }) => [
      {
        id: 'show-all',
        icon: 'fit',
        label: t('menu.showAll'),
        disabled: doc.sheets.length === 0 && doc.elements.length === 0,
        run: () => editor.zoomToFit(),
      },
      {
        id: 'zoom-100',
        icon: 'zoom',
        label: t('menu.zoom100'),
        disabled: doc.viewport.zoom === 1,
        // The spot the menu was opened on stays put.
        run: () =>
          editor.setViewport({
            x: event.screen.x - event.world.x,
            y: event.screen.y - event.world.y,
            zoom: 1,
          }),
      },
    ],
  },
  {
    id: 'canvas-background',
    target: 'canvas',
    band: BANDS.canvas.background,
    items: ({ editor, t, doc, settings }) => {
      const color = doc.canvas.color;
      const submenu: MenuEntry[] = [
        {
          id: 'canvas-color-default',
          label: t('menu.color.default'),
          check: 'radio',
          checked: color === null,
          run: () => editor.setCanvas({ color: null }),
        },
        ...choices<string>(
          'canvas-color',
          colorChoices(t, CANVAS_COLORS),
          color === null ? undefined : color.toLowerCase(),
          (value) => editor.setCanvas({ color: value }),
        ),
        SEPARATOR,
        ...choices<CanvasTemplate>(
          'canvas-template',
          templateChoices(t),
          doc.canvas.template,
          (template) => editor.setCanvas({ template }),
        ),
      ];
      return [
        { id: 'canvas-background', label: t('menu.canvasBackground'), icon: 'canvas', submenu },
        ...(settings
          ? [
              {
                id: 'canvas-settings',
                icon: 'sidebar' as const,
                label: t('menu.canvasSettings'),
                run: () => settings('canvas'),
              },
            ]
          : []),
      ];
    },
  },
];
