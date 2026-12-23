// The built-in UI's colours, light and dark, as CSS custom properties on the UI's root. Every
// part's stylesheet uses these tokens and no colours of its own (colour swatches aside: they show
// the colour they pick). The root's `data-theme` (set from the editor's resolved theme, index.ts)
// picks the set, so the UI always matches the canvas. Values follow the prototype's tokens, with
// the secondary label, the highlighted menu item, the danger red and the filled button darkened
// where the prototype's fell short of WCAG AA (4.5:1 for text) on these surfaces.

import type { Tone } from '../../color';

/** Token name (without `--dv-`) to value, per theme. */
export const UI_THEME: Readonly<Record<Tone, Readonly<Record<string, string>>>> = {
  light: {
    /** Bars, panels and buttons over the canvas: barely see-through, no blur (spec, Performa). */
    surface: 'rgba(255, 255, 255, 0.94)',
    /** Opaque cards: the export dialog, text fields, the gap around a picked colour dot. */
    'surface-solid': '#ffffff',
    'surface-hover': '#f1f1f4',
    /** Menus that may blur what is behind them (they close when the canvas pans). */
    menu: 'rgba(246, 245, 250, 0.86)',
    'menu-solid': 'rgba(246, 245, 250, 0.96)',
    line: 'rgba(0, 0, 0, 0.08)',
    'line-strong': 'rgba(0, 0, 0, 0.12)',
    shadow:
      '0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12), 0 2px 6px rgba(28, 25, 48, 0.06)',
    'shadow-menu':
      '0 0 0 0.5px rgba(0, 0, 0, 0.04), 0 14px 36px rgba(28, 25, 48, 0.2), 0 3px 8px rgba(28, 25, 48, 0.08)',
    'shadow-dialog': '0 24px 64px rgba(28, 25, 48, 0.28), 0 2px 8px rgba(28, 25, 48, 0.1)',
    /** A pressed button, a picked tab or segment: raised on its track. */
    'shadow-raised': '0 1px 3px rgba(0, 0, 0, 0.13), 0 0 0 0.5px rgba(0, 0, 0, 0.04)',
    label: 'rgba(0, 0, 0, 0.86)',
    'label-2': 'rgba(60, 60, 67, 0.78)',
    'label-3': 'rgba(0, 0, 0, 0.34)',
    fill: 'rgba(118, 118, 128, 0.12)',
    'fill-2': 'rgba(118, 118, 128, 0.2)',
    raised: '#ffffff',
    sep: 'rgba(60, 60, 67, 0.18)',
    /** The tool in use, the open Pages panel. */
    tint: '#d63a72',
    'tint-soft': 'rgba(224, 69, 123, 0.13)',
    /** Filled buttons (Export's Download) and the text on them. */
    'tint-strong': '#c9306a',
    'tint-strong-hover': '#b32a5e',
    'on-tint': '#ffffff',
    /** Picked colour dots, focus rings, drop marks. */
    sel: '#007aff',
    'sel-soft': 'rgba(0, 122, 255, 0.12)',
    /** The highlighted menu item and its text. */
    active: '#0a6ed1',
    'on-active': '#ffffff',
    danger: '#d70015',
    'danger-soft': 'rgba(215, 0, 21, 0.12)',
    'danger-active': '#d70015',
    field: '#ffffff',
    'field-line': 'rgba(0, 0, 0, 0.18)',
    tip: 'rgba(28, 28, 30, 0.92)',
    'tip-label': '#ffffff',
    'tip-label-2': 'rgba(255, 255, 255, 0.72)',
    'tip-line': 'rgba(255, 255, 255, 0.28)',
    backdrop: 'rgba(28, 25, 48, 0.28)',
    'checker-a': '#f4f4f7',
    'checker-b': '#e6e6ec',
    badge: 'rgba(28, 25, 48, 0.72)',
    'on-badge': '#ffffff',
    /** The hairline round a colour dot, so white shows on white. */
    'dot-ring': 'rgba(0, 0, 0, 0.25)',
  },
  dark: {
    surface: 'rgba(44, 42, 56, 0.94)',
    'surface-solid': '#2c2a38',
    'surface-hover': '#3a3848',
    menu: 'rgba(44, 44, 48, 0.88)',
    'menu-solid': 'rgba(44, 44, 48, 0.97)',
    line: 'rgba(255, 255, 255, 0.1)',
    'line-strong': 'rgba(255, 255, 255, 0.14)',
    shadow:
      '0 0 0 0.5px rgba(255, 255, 255, 0.05), 0 12px 32px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.3)',
    'shadow-menu':
      '0 0 0 0.5px rgba(255, 255, 255, 0.05), 0 14px 36px rgba(0, 0, 0, 0.5), 0 3px 8px rgba(0, 0, 0, 0.3)',
    'shadow-dialog': '0 24px 64px rgba(0, 0, 0, 0.55), 0 2px 8px rgba(0, 0, 0, 0.3)',
    'shadow-raised': '0 1px 3px rgba(0, 0, 0, 0.4), 0 0 0 0.5px rgba(255, 255, 255, 0.06)',
    label: 'rgba(255, 255, 255, 0.92)',
    'label-2': 'rgba(235, 235, 245, 0.66)',
    'label-3': 'rgba(255, 255, 255, 0.32)',
    fill: 'rgba(118, 118, 128, 0.24)',
    'fill-2': 'rgba(118, 118, 128, 0.34)',
    raised: '#636366',
    sep: 'rgba(84, 84, 88, 0.7)',
    tint: '#ff5c8f',
    'tint-soft': 'rgba(255, 92, 143, 0.2)',
    'tint-strong': '#ff5c8f',
    'tint-strong-hover': '#ff7aa3',
    'on-tint': '#1d0a12',
    sel: '#0a84ff',
    'sel-soft': 'rgba(10, 132, 255, 0.2)',
    active: '#0a6ed1',
    'on-active': '#ffffff',
    danger: '#ff6961',
    'danger-soft': 'rgba(255, 105, 97, 0.18)',
    'danger-active': '#d70015',
    field: '#1f1d29',
    'field-line': 'rgba(255, 255, 255, 0.18)',
    tip: 'rgba(72, 72, 74, 0.96)',
    'tip-label': '#ffffff',
    'tip-label-2': 'rgba(255, 255, 255, 0.72)',
    'tip-line': 'rgba(255, 255, 255, 0.28)',
    backdrop: 'rgba(0, 0, 0, 0.5)',
    'checker-a': '#2a2834',
    'checker-b': '#34323f',
    badge: 'rgba(0, 0, 0, 0.72)',
    'on-badge': '#ffffff',
    'dot-ring': 'rgba(255, 255, 255, 0.3)',
  },
};

const declarations = (tone: Tone) =>
  Object.entries(UI_THEME[tone])
    .map(([name, value]) => `--dv-${name}: ${value};`)
    .join(' ');

/**
 * The tokens as CSS, for the UI's stylesheet: light on the root, dark when it says
 * `data-theme="dark"`. `color-scheme` makes native controls (scrollbars, the colour picker)
 * match; `only` keeps a browser that darkens pages by itself (Android's dark mode) from changing
 * the UI and the colour swatches in it.
 */
export const THEME_STYLE: string = `
.devella-ui { ${declarations('light')} color-scheme: only light; }
.devella-ui[data-theme='dark'] { ${declarations('dark')} color-scheme: only dark; }
`;
