// Icon packs in the IconifyJSON format (spec, "Ikon, logo, dan Pustaka": no format of our own;
// every Iconify set ships in it as `@iconify-json/{prefix}`, with `info` in a file of its own).
// Checks a pack a host registers, resolves an icon or alias to its body and box, and draws it as
// SVG text. Runs without a DOM. The text is not trusted: it goes through the host's sanitizer
// before it is kept (library/api.ts), and the panel shows it only as an image.

/** An icon's box and transforms, as IconifyJSON writes them. Width and height default to 16. */
export interface IconifyDimensions {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
}

export interface IconifyTransforms {
  /** Quarter turns clockwise, 0–3. */
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
}

export interface IconifyIcon extends IconifyDimensions, IconifyTransforms {
  /** The SVG markup inside `<svg>`. */
  body: string;
  /** Kept for old names; not listed or searched. */
  hidden?: boolean;
}

export interface IconifyAlias extends IconifyDimensions, IconifyTransforms {
  parent: string;
  hidden?: boolean;
}

export interface IconifyInfo {
  /** The set's name, for example "Lucide". */
  name: string;
  version?: string;
  total?: number;
  author?: { name: string; url?: string };
  license?: { title: string; spdx?: string; url?: string };
  /** True when the icons have colours of their own (not `currentColor`). */
  palette?: boolean;
  category?: string;
}

/** An icon set: `@iconify-json/{prefix}`'s `icons.json`, with its `info.json` as `info`. */
export interface IconifyJSON extends IconifyDimensions {
  /** The set's id, for example `lucide`: letters, digits and dashes. */
  prefix: string;
  /** Name, author and license. Without it the pack is named after its prefix and has no license. */
  info?: IconifyInfo;
  icons: Record<string, IconifyIcon>;
  aliases?: Record<string, IconifyAlias>;
}

/** An icon with its alias chain applied: what `iconSvg` draws. */
export interface ResolvedIcon {
  body: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rotate: number;
  hFlip: boolean;
  vFlip: boolean;
}

/** Why a pack was not registered. */
export class IconPackError extends Error {
  constructor(message: string) {
    super(`icon pack: ${message}`);
    this.name = 'IconPackError';
  }
}

const DEFAULT_SIZE = 16;
// Alias chains longer than this are taken as loops.
const MAX_ALIAS_DEPTH = 32;
const NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const optionalNumber = (value: unknown) =>
  value === undefined || (typeof value === 'number' && Number.isFinite(value));

/**
 * Checks `value` is an IconifyJSON pack this build can draw and returns it typed. Icons without
 * a string body and aliases without a known parent are left out; a pack with no icon left, or
 * without a usable prefix, is refused with an `IconPackError`.
 */
export function readIconPack(value: unknown): IconifyJSON {
  if (!isRecord(value)) throw new IconPackError('not an object');
  const { prefix, icons, aliases, info } = value;
  if (typeof prefix !== 'string' || !NAME.test(prefix)) throw new IconPackError('bad prefix');
  if (!isRecord(icons)) throw new IconPackError('no icons');
  const pack: IconifyJSON = { prefix, icons: {} };
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) pack[key] = value[key];
  }
  for (const [name, icon] of Object.entries(icons)) {
    if (isRecord(icon) && typeof icon.body === 'string' && dimensionsOk(icon)) {
      pack.icons[name] = icon as unknown as IconifyIcon;
    }
  }
  if (Object.keys(pack.icons).length === 0) throw new IconPackError('no usable icons');
  if (isRecord(aliases)) {
    pack.aliases = {};
    for (const [name, alias] of Object.entries(aliases)) {
      if (isRecord(alias) && typeof alias.parent === 'string' && dimensionsOk(alias)) {
        pack.aliases[name] = alias as unknown as IconifyAlias;
      }
    }
  }
  if (isRecord(info) && typeof info.name === 'string') pack.info = readInfo(info);
  return pack;
}

function dimensionsOk(icon: Record<string, unknown>): boolean {
  return ['left', 'top', 'width', 'height', 'rotate'].every((k) => optionalNumber(icon[k]));
}

function readInfo(info: Record<string, unknown>): IconifyInfo {
  const out: IconifyInfo = { name: info.name as string };
  if (typeof info.version === 'string') out.version = info.version;
  if (typeof info.total === 'number') out.total = info.total;
  if (typeof info.palette === 'boolean') out.palette = info.palette;
  if (typeof info.category === 'string') out.category = info.category;
  const { author, license } = info;
  if (isRecord(author) && typeof author.name === 'string') {
    out.author = { name: author.name };
    if (typeof author.url === 'string') out.author.url = author.url;
  }
  if (isRecord(license) && typeof license.title === 'string') {
    out.license = { title: license.title };
    if (typeof license.spdx === 'string') out.license.spdx = license.spdx;
    if (typeof license.url === 'string') out.license.url = license.url;
  }
  return out;
}

/**
 * Icon or alias `name` of `pack` with its alias chain applied: the parent's body, the nearest
 * box, turns added up and flips combined. Null when there is no such icon or the chain loops.
 */
export function resolveIcon(pack: IconifyJSON, name: string): ResolvedIcon | null {
  let rotate = 0;
  let hFlip = false;
  let vFlip = false;
  const box: IconifyDimensions = {};
  const take = (from: IconifyDimensions & IconifyTransforms) => {
    for (const key of ['left', 'top', 'width', 'height'] as const) {
      if (box[key] === undefined && from[key] !== undefined) box[key] = from[key];
    }
    rotate += from.rotate ?? 0;
    hFlip = hFlip !== (from.hFlip ?? false);
    vFlip = vFlip !== (from.vFlip ?? false);
  };
  let current = name;
  for (let depth = 0; depth <= MAX_ALIAS_DEPTH; depth += 1) {
    const icon = Object.hasOwn(pack.icons, current) ? pack.icons[current] : undefined;
    if (icon) {
      take(icon);
      return {
        body: icon.body,
        left: box.left ?? pack.left ?? 0,
        top: box.top ?? pack.top ?? 0,
        width: box.width ?? pack.width ?? DEFAULT_SIZE,
        height: box.height ?? pack.height ?? DEFAULT_SIZE,
        rotate: ((rotate % 4) + 4) % 4,
        hFlip,
        vFlip,
      };
    }
    const alias =
      pack.aliases && Object.hasOwn(pack.aliases, current) ? pack.aliases[current] : null;
    if (!alias) return null;
    take(alias);
    current = alias.parent;
  }
  return null;
}

const num = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * `icon` as a standalone SVG document, its size the icon's box (flips and quarter turns drawn as
 * a transform around the body, as Iconify draws them).
 */
export function iconSvg(icon: ResolvedIcon): string {
  let { left, top, width, height, rotate } = icon;
  const transforms: string[] = [];
  if (icon.hFlip && icon.vFlip) rotate += 2;
  else if (icon.hFlip) {
    transforms.push(`translate(${num(width + left)} ${num(-top)})`, 'scale(-1 1)');
    left = 0;
    top = 0;
  } else if (icon.vFlip) {
    transforms.push(`translate(${num(-left)} ${num(height + top)})`, 'scale(1 -1)');
    left = 0;
    top = 0;
  }
  rotate %= 4;
  if (rotate === 1) {
    const c = height / 2 + top;
    transforms.unshift(`rotate(90 ${num(c)} ${num(c)})`);
  } else if (rotate === 2) {
    transforms.unshift(`rotate(180 ${num(width / 2 + left)} ${num(height / 2 + top)})`);
  } else if (rotate === 3) {
    const c = width / 2 + left;
    transforms.unshift(`rotate(-90 ${num(c)} ${num(c)})`);
  }
  if (rotate % 2 === 1) {
    [left, top] = [top, left];
    [width, height] = [height, width];
  }
  const body = transforms.length
    ? `<g transform="${transforms.join(' ')}">${icon.body}</g>`
    : icon.body;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" ` +
    `viewBox="${num(left)} ${num(top)} ${num(width)} ${num(height)}">${body}</svg>`
  );
}

/** The names of `pack`'s icons and aliases that are listed (not hidden). */
export function listedNames(pack: IconifyJSON): string[] {
  const names: string[] = [];
  for (const [name, icon] of Object.entries(pack.icons)) if (!icon.hidden) names.push(name);
  for (const [name, alias] of Object.entries(pack.aliases ?? {})) {
    if (!alias.hidden && resolveIcon(pack, name)) names.push(name);
  }
  return names;
}
