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
  test.each(all)('%s is licensed MIT', (_, pkg) => {
    expect(pkg.license).toBe('MIT');
  });

  test.each(published)('%s ships LICENSE and NOTICE', (_, pkg) => {
    expect(pkg.files).toEqual(expect.arrayContaining(['dist', 'LICENSE', 'NOTICE']));
    expect((pkg.scripts as Record<string, string>).prepack).toBe(
      'node ../../scripts/copy-legal.ts',
    );
  });

  // Workspaces resolve to src through the `@devella/source` condition; src is not in the
  // tarball, so the published exports (publishConfig, applied by pnpm pack) leave it out.
  test.each(published)('%s publishes its exports without the source condition', (_, pkg) => {
    const strip = (exports: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(exports).map(([path, target]) => [
          path,
          typeof target === 'string'
            ? target
            : Object.fromEntries(
                Object.entries(target as Record<string, string>).filter(
                  ([condition]) => condition !== '@devella/source',
                ),
              ),
        ]),
      );
    const config = pkg.publishConfig as Record<string, unknown>;
    expect(config).toMatchObject({ access: 'public', provenance: true });
    expect(config.exports).toEqual(strip(pkg.exports as Record<string, unknown>));
  });

  test('every package is released at one version', () => {
    const version = (dir: string) => all.find(([d]) => d === dir)?.[1].version;
    for (const [dir] of published) expect(version(dir)).toBe(version('packages/core'));
  });

  test('every package under packages/ is published', () => {
    expect(published.map(([dir]) => dir).sort()).toEqual([
      'packages/core',
      'packages/icons-iconify',
      'packages/react',
      'packages/web',
    ]);
  });
});
