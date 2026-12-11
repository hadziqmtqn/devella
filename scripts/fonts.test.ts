// The bundled font files: present, woff2, licensed, and in the published package. The font list
// and the `fonts` option are tested with core (packages/core/test/fonts.test.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BUNDLED_FONTS } from '../packages/core/src/fonts';

const core = join(import.meta.dirname, '../packages/core');
const fontsDir = join(core, 'fonts');
const families = readdirSync(fontsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe('bundled font files', () => {
  test('one folder per family', () => {
    expect(families.sort()).toEqual([
      'caveat',
      'gochi-hand',
      'kalam',
      'pacifico',
      'patrick-hand',
      'playpen-sans',
    ]);
  });

  test.each(BUNDLED_FONTS.map((font) => [font.name, fileURLToPath(String(font.url))]))(
    '%s is a woff2 file at %s',
    (_, path) => {
      expect(path.startsWith(fontsDir)).toBe(true);
      expect(readFileSync(path).subarray(0, 4).toString('latin1')).toBe('wOF2');
    },
  );

  test.each(families)('%s has only listed fonts and its SIL OFL licence', (family) => {
    const listed = new Set(BUNDLED_FONTS.map((font) => fileURLToPath(String(font.url))));
    const files = readdirSync(join(fontsDir, family));
    for (const file of files.filter((name) => name.endsWith('.woff2'))) {
      expect(listed.has(join(fontsDir, family, file))).toBe(true);
    }
    expect(files.filter((name) => !name.endsWith('.woff2'))).toEqual(['OFL.txt']);
    const licence = readFileSync(join(fontsDir, family, 'OFL.txt'), 'utf8');
    expect(licence).toMatch(/^Copyright /);
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  test('ship in the @devella/core package', () => {
    const pkg = JSON.parse(readFileSync(join(core, 'package.json'), 'utf8'));
    expect(pkg.files).toContain('fonts');
  });
});
