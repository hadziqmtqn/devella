import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const root = join(import.meta.dirname, '..');

function manifests(dir: string): [string, Record<string, unknown>][] {
  return readdirSync(join(root, dir)).map((name) => [
    `${dir}/${name}`,
    JSON.parse(readFileSync(join(root, dir, name, 'package.json'), 'utf8')),
  ]);
}

const all = [
  ['.', JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))],
  ...manifests('packages'),
  ...manifests('apps'),
] as [string, Record<string, unknown>][];
const published = all.filter(([, pkg]) => pkg.private !== true);

describe('package manifests', () => {
  test.each(all)('%s is licensed AGPL-3.0-only', (_, pkg) => {
    expect(pkg.license).toBe('AGPL-3.0-only');
  });

  test.each(published)('%s ships LICENSE and NOTICE', (_, pkg) => {
    expect(pkg.files).toEqual(expect.arrayContaining(['dist', 'LICENSE', 'NOTICE']));
    expect((pkg.scripts as Record<string, string>).prepack).toBe(
      'node ../../scripts/copy-legal.ts',
    );
  });

  test('every package under packages/ is published', () => {
    expect(published.map(([dir]) => dir).sort()).toEqual([
      'packages/core',
      'packages/react',
      'packages/web',
    ]);
  });
});
