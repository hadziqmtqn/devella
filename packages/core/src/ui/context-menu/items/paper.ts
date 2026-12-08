// Choices the page and canvas menus share: the paper templates there are, and colour swatches;
// and a page's own: the notebook templates, the paper texture, the cover's colours and patterns.

import type { Translate } from '../../../i18n';
import type { CanvasTemplate, PaperTemplate } from '../../../model';
import { COVER_COLORS, COVER_PATTERNS, type CoverPattern } from '../../../pages';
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

/** The four plain papers and the notebook layouts a page can have (Cover is added, not chosen). */
export function pageTemplateChoices(t: Translate): Choice<PaperTemplate>[] {
  return [
    ...templateChoices(t),
    { value: 'cornell', label: t('menu.template.cornell') },
    { value: 'daily', label: t('menu.template.daily') },
    { value: 'weekly', label: t('menu.template.weekly') },
  ];
}

export type PaperTexture = 'smooth' | 'grain';

/** Smooth or Grain paper, for any page (the cover included). */
export function textureChoices(t: Translate): Choice<PaperTexture>[] {
  return [
    { value: 'smooth', label: t('panel.texture.smooth') },
    { value: 'grain', label: t('panel.texture.grain') },
  ];
}

/** The cover's six colours, by name. */
export function coverColorChoices(t: Translate): Choice<string>[] {
  const names: Record<string, string> = {
    navy: t('cover.color.navy'),
    forest: t('cover.color.forest'),
    terracotta: t('cover.color.terracotta'),
    mustard: t('cover.color.mustard'),
    blush: t('cover.color.blush'),
    charcoal: t('cover.color.charcoal'),
  };
  return Object.entries(COVER_COLORS).map(([name, color]) => ({
    value: color,
    label: names[name] ?? name,
    swatch: color,
  }));
}

/** The cover's four patterns. */
export function coverPatternChoices(t: Translate): Choice<CoverPattern>[] {
  const names: Record<CoverPattern, string> = {
    plain: t('cover.pattern.plain'),
    linen: t('cover.pattern.linen'),
    dots: t('cover.pattern.dots'),
    stripes: t('cover.pattern.stripes'),
  };
  return COVER_PATTERNS.map((value) => ({ value, label: names[value] }));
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
