// CSS inside an imported SVG (`<style>` and `style="…"`): keeps what draws, drops what reaches
// outside the file. Same-document references (`url(#id)`) stay.

// A `url(…)` with its target unquoted, in double or in single quotes.
const URL_FN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;

/** Whether a `url(…)` target points inside the document (`#id`). */
export const isLocalRef = (target: string): boolean => target.trim().startsWith('#');

/** Whether every `url(…)` in `value` points inside the document. */
export function onlyLocalUrls(value: string): boolean {
  for (const match of value.matchAll(URL_FN)) {
    if (!isLocalRef(match[1] ?? match[2] ?? match[3] ?? '')) return false;
  }
  // A `url(` the pattern above could not read (no closing bracket, odd quoting) is not trusted.
  return !/url\s*\(/i.test(value.replace(URL_FN, ''));
}

/**
 * `css` without `@import` and with every `url(…)` to an outside resource replaced by `none`.
 * Returns '' for CSS that could hide a reference: escapes (which can spell any function or URL),
 * `image-set()` and `src()` (which take plain strings as URLs).
 */
export function cleanCss(css: string): string {
  let text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (text.includes('\\') || /(?:image-set|\bsrc)\s*\(/i.test(text)) return '';
  text = text.replace(/@import\b[^;]*;?/gi, '');
  text = text.replace(URL_FN, (whole, a, b, c) => (isLocalRef(a ?? b ?? c ?? '') ? whole : 'none'));
  if (/@import/i.test(text) || !onlyLocalUrls(text)) return '';
  return text.trim();
}
