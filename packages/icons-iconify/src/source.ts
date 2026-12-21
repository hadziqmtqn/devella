// The Iconify icon source (#261): searches the Iconify API from the Devella Library, only in the
// sets whose licence the host allows (licenses.ts). The set list is fetched on the first search,
// never at load; each search asks `/search`, then the found icons' data from `/{prefix}.json`, and
// draws them with core's Iconify code. Placed icons are sanitized and copied into the document's
// asset store by core, so documents never link back to the API.

import {
  type IconSource,
  type IconSourceItem,
  type IconSourceSearch,
  iconSvg,
  readIconPack,
  resolveIcon,
} from '@devella/core';
import {
  DEFAULT_LICENSES,
  type IconifySetInfo,
  isLogoSet,
  needsCredit,
  type SetRules,
  setAllowed,
} from './licenses';

export const DEFAULT_API_HOST = 'https://api.iconify.design';

/** Iconify's search gives 32 results at least and 999 at most. */
const LIMIT = { min: 32, max: 999, default: 64 };

/** Icons kept drawn after a search, so placing one needs no second request. */
const KEPT = 600;

/** Iconify names: lowercase letters and digits in parts joined by dashes. */
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface IconifyOptions {
  /** The Iconify API to ask, for example a self-hosted one. Default `https://api.iconify.design`. */
  apiHost?: string;
  /** SPDX ids of the licences whose sets may be searched. Default `DEFAULT_LICENSES`. */
  licenses?: readonly string[];
  /** Only the sets in `allow` (prefixes), and never those in `block`. Licences still apply. */
  sets?: { allow?: readonly string[]; block?: readonly string[] };
  /** Results per search, 32 to 999. Default 64. */
  limit?: number;
  /** The source's id. Default `iconify`. */
  id?: string;
  /** The name the Library shows. Default `Iconify`. */
  label?: string;
  /** Used for every request. Default the global `fetch`. */
  fetch?: typeof fetch;
}

/** A request to the Iconify API failed; `status` is the HTTP status, if there was one. */
export class IconifyError extends Error {
  readonly status: number | undefined;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'IconifyError';
    this.status = status;
  }
}

interface SearchResponse {
  icons?: unknown;
}

/** Makes the icon source; register it with `editor.registerIconSource`. */
export function iconifySource(options: IconifyOptions = {}): IconSource {
  const host = (options.apiHost ?? DEFAULT_API_HOST).replace(/\/+$/, '');
  const http = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const limit = Math.min(
    Math.max(Math.round(options.limit ?? LIMIT.default), LIMIT.min),
    LIMIT.max,
  );
  const rules: SetRules = {
    licenses: options.licenses ?? DEFAULT_LICENSES,
    ...(options.sets?.allow ? { allow: options.sets.allow } : {}),
    ...(options.sets?.block ? { block: options.sets.block } : {}),
  };
  const drawn = new Map<string, string>();
  let sets: Promise<Map<string, IconifySetInfo>> | null = null;

  const get = async (path: string, signal: AbortSignal): Promise<unknown> => {
    let response: Response;
    try {
      response = await http(`${host}${path}`, { signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new IconifyError(`Iconify could not be reached: ${String(error)}`);
    }
    if (!response.ok) {
      throw new IconifyError(`Iconify answered ${response.status}`, response.status);
    }
    return response.json();
  };

  // The sets that may be searched, fetched once (again after a failure).
  const allowedSets = (signal: AbortSignal) => {
    sets ??= get('/collections', signal).then(
      (value) => {
        const allowed = new Map<string, IconifySetInfo>();
        if (value && typeof value === 'object') {
          for (const [prefix, info] of Object.entries(value as Record<string, IconifySetInfo>)) {
            if (NAME.test(prefix) && info && setAllowed(prefix, info, rules)) {
              allowed.set(prefix, info);
            }
          }
        }
        return allowed;
      },
      (error) => {
        sets = null;
        throw error;
      },
    );
    return sets;
  };

  // Draws `names` of set `prefix`, keeping each icon's SVG by id.
  const draw = async (prefix: string, names: string[], signal: AbortSignal) => {
    const value = await get(`/${prefix}.json?icons=${names.join(',')}`, signal);
    let pack: ReturnType<typeof readIconPack>;
    try {
      pack = readIconPack(value);
    } catch {
      return;
    }
    if (pack.prefix !== prefix) return;
    for (const name of names) {
      const icon = resolveIcon(pack, name);
      if (!icon) continue;
      const id = `${prefix}:${name}`;
      drawn.delete(id);
      drawn.set(id, iconSvg(icon));
      if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value as string);
    }
  };

  const item = (prefix: string, name: string, info: IconifySetInfo): IconSourceItem => {
    const id = `${prefix}:${name}`;
    const license = info.license?.spdx ?? info.license?.title;
    const preview = drawn.get(id);
    return {
      id,
      name,
      pack: prefix,
      set: info.name,
      ...(info.version ? { version: info.version } : {}),
      ...(license ? { license } : {}),
      ...(preview ? { preview } : {}),
      ...(needsCredit(info) ? { attribution: true } : {}),
    };
  };

  return {
    id: options.id ?? 'iconify',
    label: options.label ?? 'Iconify',
    online: new URL(host).host,
    async search(query: string, { signal, kind }: IconSourceSearch) {
      const text = query.trim();
      if (!text) return [];
      const allowed = await allowedSets(signal);
      const prefixes = [...allowed]
        .filter(([, info]) => isLogoSet(info) === (kind === 'logos'))
        .map(([prefix]) => prefix);
      if (prefixes.length === 0) return [];
      const found = (await get(
        `/search?query=${encodeURIComponent(text)}&limit=${limit}&prefixes=${prefixes.join(',')}`,
        signal,
      )) as SearchResponse;
      const wanted = new Set(prefixes);
      const hits: [string, string][] = [];
      for (const entry of Array.isArray(found?.icons) ? found.icons : []) {
        if (typeof entry !== 'string') continue;
        const [prefix = '', name = '', ...rest] = entry.split(':');
        if (rest.length > 0 || !wanted.has(prefix) || !NAME.test(name)) continue;
        hits.push([prefix, name]);
      }
      const byPrefix = new Map<string, string[]>();
      for (const [prefix, name] of hits) {
        if (drawn.has(`${prefix}:${name}`)) continue;
        byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), name]);
      }
      await Promise.all([...byPrefix].map(([prefix, names]) => draw(prefix, names, signal)));
      return hits
        .filter(([prefix, name]) => drawn.has(`${prefix}:${name}`))
        .map(([prefix, name]) => item(prefix, name, allowed.get(prefix) as IconifySetInfo));
    },
    async load(found: IconSourceItem, { signal }: { signal: AbortSignal }) {
      const [prefix = '', name = ''] = found.id.split(':');
      const allowed = await allowedSets(signal);
      if (!allowed.has(prefix) || !NAME.test(name)) {
        throw new IconifyError(`${found.id} is not in an allowed set`);
      }
      if (!drawn.has(found.id)) await draw(prefix, [name], signal);
      const svg = drawn.get(found.id);
      if (!svg) throw new IconifyError(`${found.id} was not found`);
      return svg;
    },
  };
}
