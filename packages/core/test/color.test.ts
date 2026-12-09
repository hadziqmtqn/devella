// The colour module: reading colours, luminance, and the tones elements outside a sheet take on a
// dark canvas (spec, "Bentuk dan warna"): solid fills at lightness 19%, pattern bases 15% and
// pattern lines 34%, borders and text darker than luminance 0.25 lightened to 72%, hue kept.

import { describe, expect, test } from 'vitest';
import {
  AS_CHOSEN,
  canvasTone,
  DARK_CANVAS,
  INK_DARK_BELOW,
  luminance,
  paletteFor,
  parseColor,
  tone,
  toneOfColor,
} from '../src';

// Hue (0–360), saturation and lightness (0–1) of a `#rrggbb` colour, to check the rules by.
function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = (parseColor(hex) ?? [0, 0, 0, 1]).map((v) => v / 255) as number[] as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s: d / (1 - Math.abs(2 * l - 1)), l };
}

// One 8-bit step in a channel moves lightness by up to 1/255 and hue by a degree or two.
const L_STEP = 1 / 255;
const pastels = ['#ffc9c9', '#b2f2bb', '#a5d8ff', '#fff3bf', '#ffd8a8', '#fde4ec', '#e5dbff'];

describe('reading colours', () => {
  test('hex in four lengths and rgb() as browsers compute it', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('#1b192680')).toEqual([27, 25, 38, 128 / 255]);
    expect(parseColor('rgb(27 25 38 / 50%)')).toEqual([27, 25, 38, 0.5]);
    expect(parseColor('rgba(239, 238, 245, 1)')).toEqual([239, 238, 245, 1]);
    expect(parseColor('tomato')).toBeNull();
    expect(parseColor('auto')).toBeNull();
  });

  test('luminance runs from black to white; transparent and unreadable colours have none', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#fff')).toBeCloseTo(1);
    expect(luminance('rgb(255, 0, 0)')).toBeCloseTo(0.2126);
    expect(luminance('#0000')).toBeNull();
    expect(luminance('transparent')).toBeNull();
  });

  test('tone replaces lightness, keeps the hue, clamps saturation and leaves greys grey', () => {
    const shade = tone('#ff8800', () => 0.3, 0, 0.5);
    expect(hsl(shade).l).toBeCloseTo(0.3, 2);
    expect(hsl(shade).h).toBeCloseTo(hsl('#ff8800').h, 0);
    expect(hsl(shade).s).toBeCloseTo(0.5, 1);
    expect(hsl(tone('#808080', () => 0.2, 0.5, 1)).s).toBe(0);
    expect(tone('#f80', () => 0.3, 0, 1)).toBe(tone('#ff8800', () => 0.3, 0, 1));
    for (const other of ['auto', 'none', '', 'rgb(1, 2, 3)', '#ff880080']) {
      expect(tone(other, () => 0.3, 0, 1)).toBe(other);
    }
  });
});

describe('the canvas tone', () => {
  test('a canvas colour decides; without one (or an unreadable one) the theme does', () => {
    expect(toneOfColor('#1b1926')).toBe('dark');
    expect(toneOfColor('#efeef5')).toBe('light');
    expect(canvasTone('#1e1d2b', 'light')).toBe('dark');
    expect(canvasTone('#fffdf9', 'dark')).toBe('light');
    expect(canvasTone(null, 'dark')).toBe('dark');
    expect(canvasTone(null, 'light')).toBe('light');
    expect(canvasTone('tomato', 'dark')).toBe('dark');
    expect(paletteFor('dark')).toBe(DARK_CANVAS);
    expect(paletteFor('light')).toBe(AS_CHOSEN);
  });
});

describe('colours as chosen (paper, light canvas)', () => {
  test('fills and inks show as chosen; a pattern gets a soft base and deeper lines', () => {
    for (const color of [...pastels, '#e03131', '#2b2840']) {
      expect(AS_CHOSEN.fill(color)).toBe(color);
      expect(AS_CHOSEN.ink(color)).toBe(color);
    }
    expect(AS_CHOSEN.dark).toBe(false);
    expect(hsl(AS_CHOSEN.patternBase('#ffc9c9')).l).toBeGreaterThanOrEqual(0.95 - L_STEP);
    expect(hsl(AS_CHOSEN.patternLine('#ffc9c9')).l).toBeLessThan(hsl('#ffc9c9').l);
  });
});

describe('derived tones on a dark canvas', () => {
  test.each(pastels)('%s: solid fill at lightness 19%, same hue', (color) => {
    const shown = hsl(DARK_CANVAS.fill(color));
    expect(Math.abs(shown.l - 0.19)).toBeLessThanOrEqual(L_STEP);
    expect(Math.abs(shown.h - hsl(color).h)).toBeLessThan(3);
    // Still a colour, not a grey, and never glaring.
    expect(shown.s).toBeGreaterThan(0.2);
    expect(shown.s).toBeLessThan(0.42);
  });

  test.each(pastels)('%s: pattern base at 15% and lines at 34%, same hue', (color) => {
    const base = hsl(DARK_CANVAS.patternBase(color));
    const lines = hsl(DARK_CANVAS.patternLine(color));
    expect(Math.abs(base.l - 0.15)).toBeLessThanOrEqual(L_STEP);
    expect(Math.abs(lines.l - 0.34)).toBeLessThanOrEqual(L_STEP);
    expect(Math.abs(base.h - hsl(color).h)).toBeLessThan(3);
    expect(Math.abs(lines.h - hsl(color).h)).toBeLessThan(3);
    // The lines show on the base.
    expect(lines.l).toBeGreaterThan(base.l);
  });

  test('borders and text darker than luminance 0.25 are lightened to 72%, same hue', () => {
    expect(INK_DARK_BELOW).toBe(0.25);
    const red = '#e03131';
    expect(luminance(red)).toBeLessThan(0.25);
    const shown = hsl(DARK_CANVAS.ink(red));
    expect(Math.abs(shown.l - 0.72)).toBeLessThanOrEqual(L_STEP);
    expect(Math.abs(shown.h - hsl(red).h)).toBeLessThan(3);
    // A bright red border stands on the deep red fill of its pastel.
    expect(luminance(DARK_CANVAS.ink(red)) ?? 0).toBeGreaterThan(
      4 * (luminance(DARK_CANVAS.fill('#ffc9c9')) ?? 1),
    );
    // Black text turns light grey; grey stays grey.
    expect(DARK_CANVAS.ink('#000000')).toBe('#b8b8b8');
  });

  test('the 0.25 threshold: just below is lightened, at or above is kept', () => {
    expect(luminance('#888888')).toBeLessThan(0.25);
    expect(luminance('#898989')).toBeGreaterThanOrEqual(0.25);
    expect(hsl(DARK_CANVAS.ink('#888888')).l).toBeCloseTo(0.72, 2);
    expect(DARK_CANVAS.ink('#898989')).toBe('#898989');
    // Light and mid colours read already.
    for (const color of [...pastels, '#2f9e44', '#ffffff']) {
      expect(DARK_CANVAS.ink(color)).toBe(color);
    }
  });

  test('automatic and non-hex colours pass through', () => {
    for (const color of ['auto', 'none', 'transparent', 'rgb(0, 0, 0)']) {
      expect(DARK_CANVAS.fill(color)).toBe(color);
      expect(DARK_CANVAS.patternBase(color)).toBe(color);
      expect(DARK_CANVAS.patternLine(color)).toBe(color);
    }
    expect(DARK_CANVAS.ink('auto')).toBe('auto');
    expect(DARK_CANVAS.dark).toBe(true);
  });

  test('the same colour always gives the same tone', () => {
    const first = DARK_CANVAS.fill('#a5d8ff');
    for (let i = 0; i < 300; i += 1) DARK_CANVAS.fill(`#${i.toString(16).padStart(6, '0')}`);
    expect(DARK_CANVAS.fill('#a5d8ff')).toBe(first);
  });
});

// The prototype's own output (its `hatchColor`, `meshBase`, `tonedFill` and the shading's dark
// tone) for each Background swatch, so the canvas tones the palette as the prototype does (#144).
describe('the Background swatches as the prototype tones them', () => {
  const PROTOTYPE: Record<string, Record<string, string>> = {
    '#fde4ec': {
      line: '#f684a8',
      base: '#fde7ee',
      dFill: '#441d29',
      dBase: '#341921',
      dLine: '#822b47',
      dShade: '#73263f',
    },
    '#d5f1e7': {
      line: '#95e4c8',
      base: '#ecf9f4',
      dFill: '#1d4436',
      dBase: '#19342a',
      dLine: '#2b8263',
      dShade: '#267357',
    },
    '#dcecfb': {
      line: '#88bef1',
      base: '#e8f3fc',
      dFill: '#1d3144',
      dBase: '#192734',
      dLine: '#2b5882',
      dShade: '#264e73',
    },
    '#fff2b8': {
      line: '#ffda33',
      base: '#fffae5',
      dFill: '#443d1d',
      dBase: '#342f19',
      dLine: '#82722b',
      dShade: '#736526',
    },
    '#ffe0cc': {
      line: '#ffae7a',
      base: '#ffefe5',
      dFill: '#442c1d',
      dBase: '#342319',
      dLine: '#824d2b',
      dShade: '#734426',
    },
  };

  test.each(Object.keys(PROTOTYPE))('%s on a light desk and on paper', (color) => {
    const want = PROTOTYPE[color] as Record<string, string>;
    expect(AS_CHOSEN.fill(color)).toBe(color);
    expect(AS_CHOSEN.patternBase(color)).toBe(want.base);
    expect(AS_CHOSEN.patternLine(color)).toBe(want.line);
    expect(AS_CHOSEN.shadeLine(color)).toBe(want.line);
  });

  test.each(Object.keys(PROTOTYPE))('%s on a dark desk', (color) => {
    const want = PROTOTYPE[color] as Record<string, string>;
    expect(DARK_CANVAS.fill(color)).toBe(want.dFill);
    expect(DARK_CANVAS.patternBase(color)).toBe(want.dBase);
    expect(DARK_CANVAS.patternLine(color)).toBe(want.dLine);
    expect(DARK_CANVAS.shadeLine(color)).toBe(want.dShade);
  });
});
