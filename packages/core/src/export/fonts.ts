// Fonts inside an exported SVG. A picture drawn through an `<img>` (how export rasterises) cannot
// use the page's fonts, so the fonts its text names are embedded as data URLs in `@font-face`
// rules. They are the editor's own files (bundled, or the host's `fonts` option), never a font
// service. Which fonts and the CSS need no DOM; loading the files takes a `fetch`.

import { FONT_FEATURES, type FontSource } from '../fonts';
import type { SvgNode } from '../render/svg';

const familyKey = (name: string) => name.trim().toLowerCase();

/** Every family named in a `font-family` attribute in `node`, lower case, unquoted. */
export function usedFamilies(node: SvgNode, into: Set<string> = new Set()): Set<string> {
  const list = node.attrs['font-family'];
  if (typeof list === 'string') {
    for (const part of list.split(',')) {
      const name = familyKey(part.replace(/^\s*["']|["']\s*$/g, ''));
      if (name) into.add(name);
    }
  }
  for (const child of node.children) if (typeof child !== 'string') usedFamilies(child, into);
  return into;
}

/** The fonts of `fonts` whose family `node` uses. */
export function fontsFor(node: SvgNode, fonts: readonly FontSource[]): FontSource[] {
  const used = usedFamilies(node);
  return fonts.filter((font) => used.has(familyKey(font.name)));
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** `bytes` as base64, without `btoa` (Node and workers alike). */
export function base64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n =
      ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    out += `${BASE64[n >> 18]}${BASE64[(n >> 12) & 63]}${BASE64[(n >> 6) & 63]}${BASE64[n & 63]}`;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = (bytes[i] as number) << 16;
    out += `${BASE64[n >> 18]}${BASE64[(n >> 12) & 63]}==`;
  } else if (rest === 2) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8);
    out += `${BASE64[n >> 18]}${BASE64[(n >> 12) & 63]}${BASE64[(n >> 6) & 63]}=`;
  }
  return out;
}

const MIME: Record<string, string> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

/** The font file's type, from its URL's extension. */
function fontMime(url: string): string {
  const ext = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase() ?? 'woff2';
  return MIME[ext] ?? 'font/woff2';
}

const cssString = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`;

/** One `@font-face` rule for `font`, its file given as a data URL. */
export function fontFaceRule(font: FontSource, dataUrl: string): string {
  const parts = [
    `font-family:${cssString(font.name.trim())}`,
    `src:url(${dataUrl})`,
    `font-weight:${font.weight ?? 400}`,
    `font-style:${font.style ?? 'normal'}`,
    // As the editor adds the face (FONT_FEATURES in fonts.ts).
    `font-feature-settings:${FONT_FEATURES}`,
  ];
  if (font.unicodeRange) parts.push(`unicode-range:${font.unicodeRange}`);
  return `@font-face{${parts.join(';')}}`;
}

export type FontFetch = (
  url: string,
) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;

/**
 * Loads font files as data URLs, each once. A file that fails to load is left out (the text
 * falls back, as it would on screen) and tried again next time.
 */
export class FontEmbedder {
  readonly #fetch: FontFetch;
  readonly #cache = new Map<string, Promise<string | null>>();

  constructor(fetch: FontFetch) {
    this.#fetch = fetch;
  }

  /** `@font-face` rules for the fonts `node` uses, out of `fonts`. */
  async css(node: SvgNode, fonts: readonly FontSource[]): Promise<string> {
    const wanted = fontsFor(node, fonts);
    const rules = await Promise.all(
      wanted.map(async (font) => {
        const url = await this.#load(String(font.url));
        return url ? fontFaceRule(font, url) : '';
      }),
    );
    return rules.join('');
  }

  #load(url: string): Promise<string | null> {
    let loading = this.#cache.get(url);
    if (!loading) {
      loading = this.#fetch(url)
        .then(async (res) => {
          if (!res.ok) throw new Error(`font ${url}: ${res.ok}`);
          const bytes = new Uint8Array(await res.arrayBuffer());
          return `data:${fontMime(url)};base64,${base64(bytes)}`;
        })
        .catch(() => {
          this.#cache.delete(url);
          return null;
        });
      this.#cache.set(url, loading);
    }
    return loading;
  }
}
