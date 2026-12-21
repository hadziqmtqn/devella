// Icon packs made from the user's own SVG files (#260; spec: "a user's folder or ZIP of SVGs is
// converted to the same format"). Each file is sanitized with the host's sanitizer first, then
// becomes one IconifyJSON icon: its name from the file name, its view box kept, and a one-colour
// icon redrawn in `currentColor` so it follows the ink. ZIPs are read with the archive reader.
// Duplicates, unusable files and files past the limits are reported, not thrown. Runs without a
// DOM.

import { readZip } from '../archive/unzip';
import { isMonochrome, type SvgSanitizer, svgSize } from '../image/svg';
import type { IconifyIcon, IconifyJSON } from './iconify';

/** The most SVG files one pack takes. */
export const MAX_PACK_ICONS = 2000;
/** The largest SVG file taken, bytes. */
export const MAX_SVG_BYTES: number = 256 * 1024;
/** The largest ZIP file read, bytes. */
export const MAX_ZIP_BYTES: number = 32 * 1024 * 1024;

/** A file as the browser gives it: a Blob with a name (a `File`). */
export type NamedBlob = Blob & { readonly name: string };

/**
 * Why a file did not become an icon. `not-svg`: neither an SVG nor a ZIP; `too-large`: past
 * `MAX_SVG_BYTES` (or a ZIP past `MAX_ZIP_BYTES`); `unusable`: not an SVG the sanitizer kept, or a
 * ZIP that could not be read; `duplicate`: an icon of that name is already in the pack;
 * `too-many`: past `MAX_PACK_ICONS`.
 */
export type SvgFileProblem = 'not-svg' | 'too-large' | 'unusable' | 'duplicate' | 'too-many';

export interface SvgPackResult {
  /** The pack, or null when no file became an icon. */
  pack: IconifyJSON | null;
  /** Files left out, and why. A file inside a ZIP is named `archive.zip/inner/name.svg`. */
  problems: { file: string; problem: SvgFileProblem }[];
}

export interface SvgPackOptions {
  prefix: string;
  name: string;
  sanitize: SvgSanitizer;
  /** Kept in the pack's info (for example the folder's name). */
  author?: string;
}

const base = (path: string) => path.split('/').pop() ?? path;

/** An Iconify icon name from file name `file`: `My Icon (2).svg` → `my-icon-2`. */
export function iconNameOf(file: string): string {
  return base(file)
    .replace(/\.svg$/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A pack prefix for pack name `name`, unlike every one in `taken`. */
export function packPrefixFor(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const slug = iconNameOf(name) || 'icons';
  const stem = (slug.startsWith('my-') ? slug : `my-${slug}`).slice(0, 40).replace(/-+$/, '');
  let prefix = stem;
  for (let n = 2; used.has(prefix); n += 1) prefix = `${stem}-${n}`;
  return prefix;
}

const ROOT = /<svg\b([^>]*)>([\s\S]*)<\/svg\s*>/i;
// Root attributes that paint the drawing: kept on a group around it, as the icon has no root.
const CARRIED = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-opacity',
  'opacity',
  'color',
  'style',
];
const PAINT = /\b(fill|stroke|color)(\s*=\s*(?:"[^"]*"|'[^']*')|\s*:\s*[^;"'}]+)/gi;
const NO_COLOR = /^(none|transparent|currentcolor|inherit|initial|unset|url\(.*\))$/i;

function attr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? (match[1] ?? match[2]) : undefined;
}

// Every colour in `svg` (attribute or style) written as currentColor; `none` and the like stay.
const inInk = (svg: string) =>
  svg.replace(PAINT, (whole, _name: string, rest: string) => {
    const value = rest
      .replace(/^\s*[=:]\s*/, '')
      .replace(/^["']|["']$/g, '')
      .trim();
    return NO_COLOR.test(value) ? whole : whole.replace(value, 'currentColor');
  });

/** One sanitized SVG as an Iconify icon, or null when it has no drawing. */
export function svgToIcon(clean: string): IconifyIcon | null {
  const root = ROOT.exec(clean);
  const inner = root?.[2]?.trim();
  if (!root || !inner) return null;
  const tag = `<svg${root[1] ?? ''}>`;
  const box = (attr(tag, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  let left = 0;
  let top = 0;
  let { width, height } = svgSize(clean);
  const [bx = 0, by = 0, bw = 0, bh = 0] = box;
  if (box.length === 4 && box.every(Number.isFinite) && bw > 0 && bh > 0) {
    [left, top, width, height] = [bx, by, bw, bh];
  }
  const kept = CARRIED.flatMap((name) => {
    const value = attr(tag, name);
    return value === undefined ? [] : [`${name}="${value.replace(/"/g, '&quot;')}"`];
  });
  const mono = isMonochrome(clean);
  // One colour, with no fill on the root: shapes default to black, drawn in the ink instead.
  if (mono && attr(tag, 'fill') === undefined && !/fill\s*:/i.test(attr(tag, 'style') ?? '')) {
    kept.unshift('fill="currentColor"');
  }
  let body = kept.length > 0 ? `<g ${kept.join(' ')}>${inner}</g>` : inner;
  // One colour: drawn in currentColor, so it follows the ink (and dark mode) like Iconify's.
  if (mono) body = inInk(body);
  const icon: IconifyIcon = { body, width, height };
  if (left) icon.left = left;
  if (top) icon.top = top;
  return icon;
}

interface Entry {
  file: string;
  read: () => Promise<string>;
  size: number;
}

// The SVG files in `files`, ZIPs opened; what is not an SVG is reported.
async function entries(
  files: readonly NamedBlob[],
  problems: SvgPackResult['problems'],
): Promise<Entry[]> {
  const found: Entry[] = [];
  const decoder = new TextDecoder();
  for (const file of files) {
    // Hidden files (.DS_Store and the like) come with folders: not the user's icons.
    if (base(file.name).startsWith('.')) continue;
    if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
      if (file.size > MAX_ZIP_BYTES) {
        problems.push({ file: file.name, problem: 'too-large' });
        continue;
      }
      let inner: Awaited<ReturnType<typeof readZip>>;
      try {
        inner = await readZip(new Uint8Array(await file.arrayBuffer()));
      } catch {
        problems.push({ file: file.name, problem: 'unusable' });
        continue;
      }
      for (const entry of inner) {
        // macOS keeps resource forks and hidden files in its ZIPs: not icons.
        if (/(^|\/)(__MACOSX|\.)/.test(entry.name)) continue;
        const path = `${file.name}/${entry.name}`;
        if (!/\.svg$/i.test(entry.name)) {
          problems.push({ file: path, problem: 'not-svg' });
          continue;
        }
        found.push({
          file: path,
          size: entry.data.byteLength,
          read: async () => decoder.decode(entry.data),
        });
      }
    } else if (/\.svg$/i.test(file.name) || file.type === 'image/svg+xml') {
      found.push({ file: file.name, size: file.size, read: () => file.text() });
    } else {
      problems.push({ file: file.name, problem: 'not-svg' });
    }
  }
  return found;
}

/** Makes a pack from SVG files and ZIPs of SVG files. Never throws for a bad file. */
export async function packFromSvgFiles(
  files: readonly NamedBlob[],
  options: SvgPackOptions,
): Promise<SvgPackResult> {
  const problems: SvgPackResult['problems'] = [];
  const icons: Record<string, IconifyIcon> = {};
  let count = 0;
  for (const entry of await entries(files, problems)) {
    if (count >= MAX_PACK_ICONS) {
      problems.push({ file: entry.file, problem: 'too-many' });
      continue;
    }
    if (entry.size > MAX_SVG_BYTES) {
      problems.push({ file: entry.file, problem: 'too-large' });
      continue;
    }
    const name = iconNameOf(entry.file);
    if (!name) {
      problems.push({ file: entry.file, problem: 'unusable' });
      continue;
    }
    if (icons[name]) {
      problems.push({ file: entry.file, problem: 'duplicate' });
      continue;
    }
    let icon: IconifyIcon | null = null;
    try {
      icon = svgToIcon(await options.sanitize(await entry.read()));
    } catch {
      icon = null;
    }
    if (!icon) {
      problems.push({ file: entry.file, problem: 'unusable' });
      continue;
    }
    icons[name] = icon;
    count += 1;
  }
  if (count === 0) return { pack: null, problems };
  const pack: IconifyJSON = {
    prefix: options.prefix,
    info: { name: options.name, ...(options.author ? { author: { name: options.author } } : {}) },
    icons,
  };
  return { pack, problems };
}
