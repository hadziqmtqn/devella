import { describe, expect, test } from 'vitest';
import {
  DEFAULT_LICENSES,
  IconifyError,
  type IconifySetInfo,
  iconifySource,
  registerIconify,
  setAllowed,
} from '../src';

// A small Iconify API: sets under several licences, a search and the icon data.
const SETS: Record<string, IconifySetInfo> = {
  lucide: { name: 'Lucide', license: { title: 'ISC', spdx: 'ISC' }, category: 'UI 24px' },
  mdi: { name: 'Material Design Icons', license: { title: 'Apache 2.0', spdx: 'Apache-2.0' } },
  credit: { name: 'Credit Me', license: { title: 'CC BY 4.0', spdx: 'CC-BY-4.0' } },
  alike: { name: 'Share Alike', license: { title: 'CC BY-SA 4.0', spdx: 'CC-BY-SA-4.0' } },
  nc: { name: 'Not Commercial', license: { title: 'CC BY-NC 4.0', spdx: 'CC-BY-NC-4.0' } },
  gpl: { name: 'GPL Icons', license: { title: 'GPL 3', spdx: 'GPL-3.0' } },
  nolicense: { name: 'No Licence' },
  old: {
    name: 'Old',
    license: { title: 'MIT', spdx: 'MIT' },
    category: 'Archive / Unmaintained',
  },
  logos: {
    name: 'SVG Logos',
    license: { title: 'CC0', spdx: 'CC0-1.0' },
    category: 'Logos',
    palette: true,
    version: '1.0.0',
  },
};

const body = '<path fill="currentColor" d="M2 2h20v20H2z"/>';

function api(answers: { search?: string[]; status?: number } = {}) {
  const requests: URL[] = [];
  const fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input));
    requests.push(url);
    if (answers.status) return new Response('{}', { status: answers.status });
    if (url.pathname === '/collections') return Response.json(SETS);
    if (url.pathname === '/search') {
      const allowed = new Set(url.searchParams.get('prefixes')?.split(','));
      const icons = (answers.search ?? []).filter((id) => allowed.has(id.split(':')[0] ?? ''));
      return Response.json({ icons, total: icons.length });
    }
    const match = /^\/([a-z0-9-]+)\.json$/.exec(url.pathname);
    if (match) {
      const names = url.searchParams.get('icons')?.split(',') ?? [];
      return Response.json({
        prefix: match[1],
        width: 24,
        height: 24,
        icons: Object.fromEntries(names.map((n) => [n, { body }])),
      });
    }
    return new Response('not found', { status: 404 });
  };
  return { fetch: fetch as typeof globalThis.fetch, requests };
}

const signal = new AbortController().signal;

describe('which sets may be searched', () => {
  test('by default only licences that allow commercial use without share-alike', () => {
    const rules = { licenses: DEFAULT_LICENSES };
    const allowed = Object.entries(SETS)
      .filter(([prefix, info]) => setAllowed(prefix, info, rules))
      .map(([prefix]) => prefix);
    expect(allowed).toEqual(['lucide', 'mdi', 'credit', 'logos']);
  });

  test('the host can allow more licences, name the sets, or block some', () => {
    const more = { licenses: [...DEFAULT_LICENSES, 'cc-by-sa-4.0'] };
    expect(setAllowed('alike', SETS.alike as IconifySetInfo, more)).toBe(true);
    const only = { licenses: DEFAULT_LICENSES, allow: ['lucide', 'old', 'nc'] };
    expect(setAllowed('lucide', SETS.lucide as IconifySetInfo, only)).toBe(true);
    expect(setAllowed('mdi', SETS.mdi as IconifySetInfo, only)).toBe(false);
    // Named, so an archived set may be searched; the licence still applies.
    expect(setAllowed('old', SETS.old as IconifySetInfo, only)).toBe(true);
    expect(setAllowed('nc', SETS.nc as IconifySetInfo, only)).toBe(false);
    const block = { licenses: DEFAULT_LICENSES, block: ['mdi'] };
    expect(setAllowed('mdi', SETS.mdi as IconifySetInfo, block)).toBe(false);
  });
});

describe('the Iconify source', () => {
  test('asks nothing until searched, then only the allowed sets of the tab', async () => {
    const { fetch, requests } = api({
      search: ['lucide:house', 'mdi:home', 'nc:home', 'credit:home', 'logos:github'],
    });
    const source = iconifySource({ fetch });
    expect(source.online).toBe('api.iconify.design');
    expect(requests).toHaveLength(0);

    const items = await source.search('home', { signal, kind: 'icons' });
    const search = requests.find((r) => r.pathname === '/search');
    expect(search?.searchParams.get('query')).toBe('home');
    expect(search?.searchParams.get('limit')).toBe('64');
    expect(search?.searchParams.get('prefixes')?.split(',').sort()).toEqual([
      'credit',
      'lucide',
      'mdi',
    ]);
    expect(items.map((i) => i.id)).toEqual(['lucide:house', 'mdi:home', 'credit:home']);
    expect(items[0]).toMatchObject({
      name: 'house',
      pack: 'lucide',
      set: 'Lucide',
      license: 'ISC',
    });
    expect(items[0]?.preview).toContain('viewBox="0 0 24 24"');
    expect(items[0]?.attribution).toBeUndefined();
    expect(items[2]?.attribution).toBe(true);

    const logos = await source.search('github', { signal, kind: 'logos' });
    expect(logos.map((i) => i.id)).toEqual(['logos:github']);
    expect(logos[0]?.version).toBe('1.0.0');
    // The set list is fetched once.
    expect(requests.filter((r) => r.pathname === '/collections')).toHaveLength(1);
  });

  test('ignores what the API returns outside the allowed sets or with odd names', async () => {
    const { fetch } = api({ search: ['nc:home', 'lucide:../x', 'lucide:a:b', 'lucide:ok'] });
    const source = iconifySource({ fetch, sets: { allow: ['lucide', 'nc'] } });
    const items = await source.search('x', { signal, kind: 'icons' });
    expect(items.map((i) => i.id)).toEqual(['lucide:ok']);
  });

  test('loads the SVG it drew, and refuses an icon outside the allowed sets', async () => {
    const { fetch, requests } = api({ search: ['lucide:house'] });
    const source = iconifySource({ fetch, apiHost: 'https://icons.example.test/' });
    expect(source.online).toBe('icons.example.test');
    const [item] = await source.search('house', { signal, kind: 'icons' });
    if (!item) throw new Error('nothing found');
    const before = requests.length;
    const svg = await source.load(item, { signal });
    expect(svg).toContain(body);
    expect(requests).toHaveLength(before);
    expect(requests.every((r) => r.origin === 'https://icons.example.test')).toBe(true);
    await expect(source.load({ id: 'nc:home', name: 'home' }, { signal })).rejects.toThrow(
      IconifyError,
    );
    // Not drawn yet: fetched on load.
    expect(await source.load({ id: 'mdi:home', name: 'home' }, { signal })).toContain(body);
  });

  test('an empty query asks nothing; limits stay within what Iconify accepts', async () => {
    const { fetch, requests } = api({ search: [] });
    expect(await iconifySource({ fetch }).search('  ', { signal, kind: 'icons' })).toEqual([]);
    expect(requests).toHaveLength(0);
    await iconifySource({ fetch, limit: 5 }).search('a', { signal, kind: 'icons' });
    await iconifySource({ fetch, limit: 5000 }).search('a', { signal, kind: 'icons' });
    const limits = requests
      .filter((r) => r.pathname === '/search')
      .map((r) => r.searchParams.get('limit'));
    expect(limits).toEqual(['32', '999']);
  });

  test('a failure rejects with the status, and the set list is asked again next time', async () => {
    const failing = api({ status: 429 });
    const source = iconifySource({ fetch: failing.fetch });
    await expect(source.search('home', { signal, kind: 'icons' })).rejects.toMatchObject({
      name: 'IconifyError',
      status: 429,
    });
    await expect(source.search('home', { signal, kind: 'icons' })).rejects.toThrow();
    expect(failing.requests.filter((r) => r.pathname === '/collections')).toHaveLength(2);

    const offline = iconifySource({
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(offline.search('home', { signal, kind: 'icons' })).rejects.toThrow(
      /could not be reached/,
    );
  });

  test('registerIconify adds the source to an editor', () => {
    const added: string[] = [];
    const stop = registerIconify(
      {
        registerIconSource: (source) => {
          added.push(source.id);
          return () => added.splice(added.indexOf(source.id), 1);
        },
      },
      { id: 'icons-online', label: 'Icons online' },
    );
    expect(added).toEqual(['icons-online']);
    stop();
    expect(added).toEqual([]);
  });
});
