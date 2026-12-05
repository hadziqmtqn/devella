// Link addresses: what a link may point to, and pages named by `#Page name`.

import type { Document, Sheet } from '../model';
import type { Frozen } from '../store';

const SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'];

/**
 * A typed address as a link keeps it, or null when it may not be one. `#Page name` names a page;
 * an email address gets `mailto:`, an address without a scheme `https://`. Only http, https,
 * mailto and tel are accepted.
 */
export function normalizeLink(input: string): string | null {
  let v = input.trim();
  if (!v) return null;
  if (v.startsWith('#')) {
    const name = v.slice(1).trim();
    return name ? `#${name}` : null;
  }
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(v)) v = `mailto:${v}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`;
  try {
    const url = new URL(v);
    return SCHEMES.includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** Whether `href` names a page of the document (`#Page name`). */
export function isPageLink(href: string): boolean {
  return href.startsWith('#');
}

/** The page `href` (`#Page name`, any case, or `#<page id>`) names, if there is one. */
export function pageOfLink(doc: Frozen<Document>, href: string): Frozen<Sheet> | undefined {
  let key = href.replace(/^#/, '');
  try {
    key = decodeURIComponent(key);
  } catch {
    // Kept as typed.
  }
  key = key.trim().toLowerCase();
  return (
    doc.sheets.find((sheet) => sheet.id.toLowerCase() === key) ??
    doc.sheets.find((sheet) => sheet.name.trim().toLowerCase() === key)
  );
}
