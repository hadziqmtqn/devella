// Choices the page and canvas menus share: the paper templates there are, and colour swatches.

import type { Translate } from '../../../i18n';
import type { CanvasTemplate } from '../../../model';
import type { Choice } from './common';

/** Blank, lined, grid and dotted. */
export function templateChoices(t: Translate): Choice<CanvasTemplate>[] {
  return [
    { value: 'blank', label: t('menu.template.blank') },
    { value: 'lined', label: t('menu.template.lined') },
    { value: 'grid', label: t('menu.template.grid') },
    { value: 'dot', label: t('menu.template.dot') },
  ];
}

/** One swatch per colour of `colors` (PAPER_COLORS or CANVAS_COLORS), by name. */
export function colorChoices(
  t: Translate,
  colors: Readonly<Record<string, string>>,
): Choice<string>[] {
  return Object.entries(colors).map(([name, color]) => ({
    value: color.toLowerCase(),
    label: colorName(t, name),
    swatch: color,
  }));
}

function colorName(t: Translate, name: string): string {
  switch (name) {
    case 'white':
      return t('menu.color.white');
    case 'cream':
      return t('menu.color.cream');
    case 'pink':
      return t('menu.color.pink');
    case 'blue':
      return t('menu.color.blue');
    case 'green':
      return t('menu.color.green');
    case 'lightGray':
      return t('menu.color.lightGray');
    case 'dark':
      return t('menu.color.dark');
    default:
      return name;
  }
}
