import { describe, expect, test } from 'vitest';
import { writeZip } from '../src/export/zip';
import {
  iconNameOf,
  MAX_PACK_ICONS,
  MAX_SVG_BYTES,
  type NamedBlob,
  packFromSvgFiles,
  packPrefixFor,
  svgToIcon,
} from '../src/library/convert';
import { iconSvg, readIconPack, resolveIcon } from '../src/library/iconify';

const file = (name: string, text: string, type = 'image/svg+xml'): NamedBlob =>
  Object.assign(new Blob([text], { type }), { name });

// A stand-in sanitizer: drops scripts, refuses what is not an <svg>.
const sanitize = (svg: string) => {
  if (!/<svg\b/i.test(svg)) throw new Error('not an svg');
  return svg.replace(/<script[\s\S]*?<\/script>/gi, '');
};

const square =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>';

describe('one SVG as an icon', () => {
  test('keeps the view box, and carries the root paint onto a group', () => {
    const icon = svgToIcon(
      '<svg viewBox="2 3 10 12" fill="none" stroke="#333" stroke-width="2"><path d="M1 1h4"/></svg>',
    );
    expect(icon).toEqual({
      left: 2,
      top: 3,
      width: 10,
      height: 12,
      // One colour: the stroke is drawn in the ink.
      body: '<g fill="none" stroke="currentColor" stroke-width="2"><path d="M1 1h4"/></g>',
    });
  });

  test('a one-colour icon without a fill is drawn in the ink; a coloured one keeps its colours', () => {
    expect(svgToIcon(square)?.body).toBe('<g fill="currentColor"><path d="M2 2h20v20H2z"/></g>');
    expect(
      svgToIcon('<svg viewBox="0 0 8 8"><path style="fill:#000;stroke:none" d="M1"/></svg>')?.body,
    ).toBe('<g fill="currentColor"><path style="fill:currentColor;stroke:none" d="M1"/></g>');
    const colored =
      '<svg viewBox="0 0 8 8"><path fill="red" d="M1"/><path fill="#00f" d="M2"/></svg>';
    expect(svgToIcon(colored)?.body).toBe('<path fill="red" d="M1"/><path fill="#00f" d="M2"/>');
  });

  test('without a view box the size it asks for is used; nothing drawn is no icon', () => {
    expect(svgToIcon('<svg width="16" height="20"><path d="M1"/></svg>')).toMatchObject({
      width: 16,
      height: 20,
    });
    expect(svgToIcon('<svg viewBox="0 0 8 8"></svg>')).toBeNull();
    expect(svgToIcon('<p>no</p>')).toBeNull();
  });

  test('round-trips through Iconify drawing', () => {
    const icon = svgToIcon(square);
    const pack = readIconPack({ prefix: 'my-x', icons: { a: icon } });
    const svg = iconSvg(resolveIcon(pack, 'a') as never);
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('currentColor');
  });
});

describe('names', () => {
  test('icon names come from file names', () => {
    expect(iconNameOf('Icons/My Icon (2).SVG')).toBe('my-icon-2');
    expect(iconNameOf('café_crème.svg')).toBe('cafe-creme');
    expect(iconNameOf('---.svg')).toBe('');
  });

  test('pack prefixes start with my- and never clash', () => {
    expect(packPrefixFor('Brand Kit', [])).toBe('my-brand-kit');
    expect(packPrefixFor('Brand Kit', ['my-brand-kit', 'my-brand-kit-2'])).toBe('my-brand-kit-3');
    expect(packPrefixFor('!!!', [])).toBe('my-icons');
  });
});

describe('a pack from files', () => {
  const options = { prefix: 'my-kit', name: 'Kit', sanitize };

  test('SVG files become icons; the rest is reported', async () => {
    const { pack, problems } = await packFromSvgFiles(
      [
        file('house.svg', square),
        file('House.svg', square),
        file('notes.txt', 'hi', 'text/plain'),
        file('.DS_Store', '', ''),
        file('broken.svg', 'not svg at all'),
        file('evil.svg', `${square.replace('</svg>', '<script>alert(1)</script></svg>')}`),
        file('huge.svg', `<svg viewBox="0 0 1 1"><desc>${'x'.repeat(MAX_SVG_BYTES)}</desc></svg>`),
      ],
      options,
    );
    expect(Object.keys(pack?.icons ?? {})).toEqual(['house', 'evil']);
    expect(pack?.icons.evil?.body).not.toMatch(/script/);
    expect(pack?.info?.name).toBe('Kit');
    expect(problems).toEqual([
      { file: 'notes.txt', problem: 'not-svg' },
      { file: 'House.svg', problem: 'duplicate' },
      { file: 'broken.svg', problem: 'unusable' },
      { file: 'huge.svg', problem: 'too-large' },
    ]);
  });

  test('a ZIP of SVGs is opened; its hidden files are left out', async () => {
    const bytes = await writeZip([
      { name: 'kit/a.svg', data: new TextEncoder().encode(square) },
      { name: 'kit/b.svg', data: new TextEncoder().encode(square) },
      { name: '__MACOSX/kit/._a.svg', data: new Uint8Array([0]) },
      { name: 'kit/readme.md', data: new TextEncoder().encode('#') },
    ]);
    const zip = file('kit.zip', '', 'application/zip');
    const real = Object.assign(new Blob([bytes as BlobPart], { type: 'application/zip' }), {
      name: zip.name,
    });
    const { pack, problems } = await packFromSvgFiles([real], options);
    expect(Object.keys(pack?.icons ?? {})).toEqual(['a', 'b']);
    expect(problems).toEqual([{ file: 'kit.zip/kit/readme.md', problem: 'not-svg' }]);
    const bad = await packFromSvgFiles([file('bad.zip', 'nope', 'application/zip')], options);
    expect(bad).toEqual({ pack: null, problems: [{ file: 'bad.zip', problem: 'unusable' }] });
  });

  test(`takes ${MAX_PACK_ICONS} icons at most`, async () => {
    const files = Array.from({ length: MAX_PACK_ICONS + 2 }, (_, i) => file(`i${i}.svg`, square));
    const { pack, problems } = await packFromSvgFiles(files, options);
    expect(Object.keys(pack?.icons ?? {})).toHaveLength(MAX_PACK_ICONS);
    expect(problems.map((p) => p.problem)).toEqual(['too-many', 'too-many']);
  });

  test('no usable file makes no pack', async () => {
    expect((await packFromSvgFiles([file('a.txt', 'x', 'text/plain')], options)).pack).toBeNull();
  });
});
