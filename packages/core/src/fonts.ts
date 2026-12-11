// The handwriting fonts Devella ships with, adding fonts to the page when an editor mounts, and
// hearing when the page's fonts have finished loading, so text can be measured again.
//
// The files sit in the package's `fonts/` folder, each with its SIL Open Font License (see the
// README there). `new URL('../fonts/…', import.meta.url)` finds them from `src/` and from `dist/`
// alike, and bundlers copy each file into the host's own build, so fonts load from wherever
// Devella is served and never from a font service. The list needs no DOM; `registerFonts` and
// `onFontsLoaded` do.

/** A font file for the editor. */
export interface FontSource {
  /** Family name, as text styles name it, for example `'Caveat'`. */
  name: string;
  /** The font file, preferably woff2. A relative URL resolves against the page. */
  url: string | URL;
  /** CSS `font-weight`: `400`, `700`, or a range such as `'400 700'` for a variable font. Default 400. */
  weight?: number | string;
  /** Default `normal`. */
  style?: 'normal' | 'italic';
  /** CSS `unicode-range`. The browser downloads the file only for text in this range. Default: all. */
  unicodeRange?: string;
}

/** The font new text uses. */
export const DEFAULT_FONT = 'Patrick Hand';

// The Latin subset as Google Fonts cuts it; the bundled files hold nothing else.
const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, ' +
  'U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

const bundled = (name: string, url: URL, weight: number | string): Readonly<FontSource> =>
  Object.freeze({ name, url: url.href, weight, unicodeRange: LATIN });

/**
 * The bundled fonts, default first: Latin-subset woff2 files under the SIL Open Font License 1.1.
 * Caveat is one variable file for weights 400 to 700; Kalam has a 400 and a 700 file, Playpen Sans
 * a 400 and a 600 file (as the prototype uses it).
 */
export const BUNDLED_FONTS: readonly Readonly<FontSource>[] = Object.freeze([
  // One literal path per file: bundlers only follow `new URL()` with a fixed string.
  bundled(
    DEFAULT_FONT,
    new URL('../fonts/patrick-hand/patrick-hand-latin-400-normal.woff2', import.meta.url),
    400,
  ),
  bundled(
    'Caveat',
    new URL('../fonts/caveat/caveat-latin-wght-normal.woff2', import.meta.url),
    '400 700',
  ),
  bundled(
    'Gochi Hand',
    new URL('../fonts/gochi-hand/gochi-hand-latin-400-normal.woff2', import.meta.url),
    400,
  ),
  bundled('Kalam', new URL('../fonts/kalam/kalam-latin-400-normal.woff2', import.meta.url), 400),
  bundled('Kalam', new URL('../fonts/kalam/kalam-latin-700-normal.woff2', import.meta.url), 700),
  bundled(
    'Playpen Sans',
    new URL('../fonts/playpen-sans/playpen-sans-latin-400-normal.woff2', import.meta.url),
    400,
  ),
  bundled(
    'Playpen Sans',
    new URL('../fonts/playpen-sans/playpen-sans-latin-600-normal.woff2', import.meta.url),
    600,
  ),
  bundled(
    'Pacifico',
    new URL('../fonts/pacifico/pacifico-latin-400-normal.woff2', import.meta.url),
    400,
  ),
]);

// Font family names ignore case and surrounding space.
const familyKey = (name: string) => name.trim().toLowerCase();

/**
 * The fonts an editor registers: the bundled ones, minus any family that `fonts` names, then
 * `fonts`. Throws a `TypeError` for an entry without a name or a URL.
 */
export function resolveFonts(fonts: readonly FontSource[] = []): FontSource[] {
  fonts.forEach((font, i) => {
    if (typeof font?.name !== 'string' || font.name.trim() === '') {
      throw new TypeError(`fonts[${i}] needs a name`);
    }
    if (font.url == null || String(font.url).trim() === '') {
      throw new TypeError(`fonts[${i}] (${font.name}) needs a url`);
    }
  });
  const replaced = new Set(fonts.map((font) => familyKey(font.name)));
  return [...BUNDLED_FONTS.filter((font) => !replaced.has(familyKey(font.name))), ...fonts];
}

// Quoted for CSS `url()`.
const cssString = (value: string) => `"${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

/**
 * Contextual alternates off on each face Devella adds, and embeds in an export (export/fonts.ts):
 * the same as TEXT_LIGATURES in render/text.ts, but Canvas 2D, which measures text for layout,
 * has no `font-variant-ligatures`, so only the face itself makes it measure letters as drawn.
 */
export const FONT_FEATURES = '"calt" 0';

// The faces added to each page's font set, by what they load, so that editors share them.
const added = new WeakMap<FontFaceSet, Map<string, FontFace>>();

/**
 * Adds the bundled fonts and `fonts` (as `resolveFonts` merges them) to the page's
 * `document.fonts`, as `createEditor` does when it mounts. Faces already added are kept, not
 * added twice. The browser downloads a file the first time text uses it, and `document.fonts`
 * reports it loading and loaded. Faces stay after an editor is destroyed, so the next one does
 * not download them again.
 *
 * Family names belong to the whole page: if two editors add different files under one name, the
 * page has both and the browser picks one. Does nothing without the CSS Font Loading API (Node,
 * a document without a window).
 */
export function registerFonts(
  doc: Pick<globalThis.Document, 'fonts' | 'defaultView'>,
  fonts?: readonly FontSource[],
): void {
  const list = resolveFonts(fonts);
  const set = doc.fonts as FontFaceSet | undefined;
  const Face = doc.defaultView?.FontFace;
  if (!set || typeof Face !== 'function') return;
  let faces = added.get(set);
  if (!faces) {
    faces = new Map();
    added.set(set, faces);
  }
  for (const font of list) {
    const descriptors: FontFaceDescriptors = {
      weight: String(font.weight ?? 400),
      style: font.style ?? 'normal',
      display: 'swap',
      // One shape per letter, measured as drawn.
      featureSettings: FONT_FEATURES,
    };
    if (font.unicodeRange) descriptors.unicodeRange = font.unicodeRange;
    const source = `url(${cssString(String(font.url))})`;
    const key = JSON.stringify([familyKey(font.name), source, descriptors]);
    const known = faces.get(key);
    if (known && set.has(known)) continue;
    const face = new Face(font.name.trim(), source, descriptors);
    faces.set(key, face);
    set.add(face);
  }
}

/**
 * Calls `loaded` each time a wave of font loading on the page is over, so that text measured with
 * a fallback font can be measured again. Returns a function that stops it; `loaded` is not called
 * after that, even for a wave already under way. Does nothing without the CSS Font Loading API.
 */
export function onFontsLoaded(
  doc: Pick<globalThis.Document, 'fonts'> | undefined,
  loaded: () => void,
): () => void {
  // The closures below hold `fonts` for as long as this listens: WebKit garbage-collects a
  // `document.fonts` wrapper that no script holds, and the listeners on it go with it (#83).
  const fonts = doc?.fonts;
  let stopped = false;
  // Once per wave of loading, when it is over. WebKit fires `loading` but never `loadingdone` for
  // FontFace objects, so `ready` is what tells; `loadingdone` comes before `ready` settles.
  let waiting = false;
  const afterLoading = () => {
    if (waiting || !fonts?.ready) return;
    waiting = true;
    fonts.ready.then(
      () => {
        waiting = false;
        if (!stopped) loaded();
      },
      () => {
        waiting = false;
      },
    );
  };
  fonts?.addEventListener?.('loading', afterLoading);
  fonts?.addEventListener?.('loadingdone', afterLoading);
  if (fonts?.status === 'loading') afterLoading();
  return () => {
    stopped = true;
    fonts?.removeEventListener?.('loading', afterLoading);
    fonts?.removeEventListener?.('loadingdone', afterLoading);
  };
}
