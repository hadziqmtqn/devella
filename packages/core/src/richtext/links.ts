// Link addresses: what a link may point to, and pages named by `#Page name`.

import type { Document, Sheet } from '../model';
import { pageOrder } from '../pages/layout';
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

/** At most this many page names are suggested. */
const SUGGESTIONS = 8;

/**
 * The page links (`#Page name`) the link box suggests for what is typed in it, `typed`: every
 * page while it is empty or just `#`; else the pages whose name contains the words after an
 * optional `#`, those that start with them first, leaving out the one typed in full. What looks
 * like a web, mail or phone address gets none. Page order otherwise, without repeats.
 */
export function linkSuggestions(names: readonly string[], typed: string): string[] {
  const raw = typed.trim();
  const query = raw.replace(/^#/, '').trim().toLowerCase();
  if (!raw.startsWith('#') && /[:/@.]/.test(raw)) return [];
  const seen = new Set<string>();
  const first: string[] = [];
  const rest: string[] = [];
  for (const name of names) {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    if (query && key === query) continue;
    if (!query || key.startsWith(query)) first.push(`#${clean}`);
    else if (key.includes(query)) rest.push(`#${clean}`);
  }
  return [...first, ...rest].slice(0, SUGGESTIONS);
}

/** `linkSuggestions` for the pages of `doc`, in page order. */
export function pageLinkSuggestions(doc: Frozen<Document>, typed: string): string[] {
  return linkSuggestions(
    pageOrder(doc).map((sheet) => sheet.name),
    typed,
  );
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
