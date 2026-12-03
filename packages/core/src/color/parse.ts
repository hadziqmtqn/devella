// Colours as numbers: a CSS colour string read into RGB, its relative luminance, and a hex colour
// with its HSL lightness and saturation replaced. Pure functions without a DOM, so the editor, an
// export in Node and the watermark (which reads colours back from computed styles) share them.

/** Red, green and blue 0–255, alpha 0–1. */
export type Rgba = [r: number, g: number, b: number, a: number];

/** A hex colour (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) or `rgb()` / `rgba()`, or null. */
export function parseColor(color: string): Rgba | null {
  const value = color.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const [r, g, b, a = 255] = (full.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16));
    return [r ?? 0, g ?? 0, b ?? 0, a / 255];
  }
  // As browsers compute colours: `rgb(1, 2, 3)`, `rgba(1, 2, 3, 0.5)`, `rgb(1 2 3 / 50%)`.
  const rgb = /^rgba?\(([^)]*)\)$/.exec(value)?.[1];
  if (!rgb) return null;
  const parts = rgb.split(/[\s,/]+/).filter(Boolean);
  const channel = (part: string | undefined, max: number) => {
    if (part === undefined) return max;
    const n = Number.parseFloat(part);
    return part.endsWith('%') ? (n / 100) * max : n;
  };
  const [r, g, b] = parts.slice(0, 3).map((part) => channel(part, 255));
  if (r === undefined || g === undefined || b === undefined || parts.length < 3) return null;
  if ([r, g, b].some(Number.isNaN)) return null;
  return [r, g, b, channel(parts[3], 1)];
}

/** Relative luminance (WCAG) 0–1, or null for colours it cannot read and fully transparent ones. */
export function luminance(color: string): number | null {
  const rgba = parseColor(color);
  if (!rgba || rgba[3] === 0) return null;
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgba[0]) + 0.7152 * linear(rgba[1]) + 0.0722 * linear(rgba[2]);
}

/**
 * `hex` (`#rgb` or `#rrggbb`) with its lightness replaced by `pickL(lightness, hue)` and its
 * saturation kept within `sMin`..`sMax`; the hue stays, and greys stay grey. Lightness and
 * saturation are 0..1, hue 0..360. Anything else (`auto`, `none`, `rgb()`) comes back unchanged.
 */
export function tone(
  hex: string,
  pickL: (l: number, h: number) => number,
  sMin: number,
  sMax: number,
): string {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return hex;
  const [r, g, b] = (parseColor(hex) as Rgba).map((v) => v / 255) as Rgba;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  const s0 = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) {
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const L = pickL(l, h);
  const S = d ? Math.min(sMax, Math.max(s0, sMin)) : 0;
  const C = (1 - Math.abs(2 * L - 1)) * S;
  const X = C * (1 - Math.abs(((h / 60) % 2) - 1));
  const M = L - C / 2;
  const [r1, g1, b1] =
    h < 60
      ? [C, X, 0]
      : h < 120
        ? [X, C, 0]
        : h < 180
          ? [0, C, X]
          : h < 240
            ? [0, X, C]
            : h < 300
              ? [X, 0, C]
              : [C, 0, X];
  const hex2 = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + M)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex2(r1)}${hex2(g1)}${hex2(b1)}`;
}
