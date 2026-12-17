// Packs the packages a release publishes and checks the tarballs before anything reaches npm:
// the manifest pnpm wrote (no `workspace:` ranges, no source condition), every export target and
// bundled font present, LICENSE, NOTICE and README included, one version for all of them, and the
// tag matching it. Then installs the tarballs into an empty project and imports them in Node.
//
// Run after `pnpm build`:  pnpm check:pack [--out <dir>] [--tag v0.1.0]
// The tarballs stay in --out (default: a temporary folder) for `npm publish <tarball>`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// In publish order: web depends on core.
const RELEASED = ['core', 'web'] as const;

const root = join(import.meta.dirname, '..');
const { values } = parseArgs({ options: { out: { type: 'string' }, tag: { type: 'string' } } });
const out = resolve(values.out ?? mkdtempSync(join(tmpdir(), 'devella-pack-')));
mkdirSync(out, { recursive: true });

const problems: string[] = [];
const fail = (message: string) => problems.push(message);

interface Manifest {
  name: string;
  version: string;
  exports: Record<string, string | Record<string, string>>;
  dependencies?: Record<string, string>;
}

const run = (command: string, args: string[], cwd = root) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const packed: { manifest: Manifest; tarball: string }[] = [];
for (const name of RELEASED) {
  const dir = join(root, 'packages', name);
  const local = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;
  const tarball = join(
    out,
    `${local.name.replace('@', '').replace('/', '-')}-${local.version}.tgz`,
  );
  run('pnpm', ['pack', '--pack-destination', out], dir);

  const entries = new Set(
    run('tar', ['-tzf', tarball])
      .split('\n')
      .filter(Boolean)
      .map((entry) => entry.replace(/^package\//, '')),
  );
  const manifest = JSON.parse(run('tar', ['-xzOf', tarball, 'package/package.json'])) as Manifest;
  const label = `${manifest.name}@${manifest.version}`;

  for (const file of ['package.json', 'README.md', 'LICENSE', 'NOTICE']) {
    if (!entries.has(file)) fail(`${label}: ${file} is not in the tarball`);
  }
  if ([...entries].some((entry) => entry.startsWith('src/'))) {
    fail(`${label}: src/ should not be in the tarball`);
  }

  for (const [path, target] of Object.entries(manifest.exports)) {
    const conditions = typeof target === 'string' ? { default: target } : target;
    for (const [condition, file] of Object.entries(conditions)) {
      if (condition === '@devella/source') {
        fail(`${label}: export "${path}" still has the @devella/source condition`);
      } else if (!entries.has(posix.normalize(file))) {
        fail(`${label}: export "${path}" (${condition}) points at ${file}, not in the tarball`);
      }
    }
  }

  for (const [dependency, range] of Object.entries(manifest.dependencies ?? {})) {
    if (range.startsWith('workspace:')) fail(`${label}: ${dependency} is still ${range}`);
  }

  // Fonts are found at run time with `new URL('../fonts/…', import.meta.url)` from dist/.
  for (const script of [...entries].filter((entry) => /^dist\/.*\.js$/.test(entry))) {
    const code = run('tar', ['-xzOf', tarball, `package/${script}`]);
    for (const match of code.matchAll(/new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g)) {
      const file = posix.join(posix.dirname(script), match[1] as string);
      if (!entries.has(file)) fail(`${label}: ${script} loads ${match[1]}, not in the tarball`);
    }
  }
  for (const folder of new Set(
    [...entries].filter((e) => e.startsWith('fonts/')).map((e) => posix.dirname(e)),
  )) {
    if (folder !== 'fonts' && !entries.has(`${folder}/OFL.txt`)) {
      fail(`${label}: ${folder} has no OFL.txt`);
    }
  }

  packed.push({ manifest, tarball });
  console.log(`packed ${label} (${entries.size} files) → ${tarball}`);
}

const versions = new Set(packed.map(({ manifest }) => manifest.version));
if (versions.size > 1) fail(`packages have different versions: ${[...versions].join(', ')}`);
const [version] = versions;
if (values.tag !== undefined && values.tag !== `v${version}`) {
  fail(`tag ${values.tag} does not match the package version ${version} (expected v${version})`);
}

if (problems.length === 0) {
  // Installs the tarballs the way a user would (registry dependencies, no workspace links) and
  // imports them. Core runs without a DOM; the web package must import cleanly in Node too.
  const project = mkdtempSync(join(tmpdir(), 'devella-smoke-'));
  try {
    writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }\n');
    run(
      'npm',
      ['install', '--no-audit', '--no-fund', ...packed.map(({ tarball }) => tarball)],
      project,
    );
    writeFileSync(
      join(project, 'smoke.js'),
      [
        "import { createEmptyDocument, loadDocument, SCHEMA_VERSION } from '@devella/core';",
        "import { TAG_NAME } from '@devella/web';",
        "const doc = loadDocument(JSON.parse(JSON.stringify(createEmptyDocument('Smoke'))));",
        "if (doc.schemaVersion !== SCHEMA_VERSION) throw new Error('schemaVersion mismatch');",
        "if (TAG_NAME !== 'devella-canvas') throw new Error('unexpected tag name');",
        "console.log('smoke: imported @devella/core and @devella/web, schema', SCHEMA_VERSION);",
        '',
      ].join('\n'),
    );
    process.stdout.write(run('node', ['smoke.js'], project));
  } catch (error) {
    fail(`installing or importing the tarballs failed: ${(error as Error).message}`);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exit(1);
}
console.log(
  `pack: ${packed.map(({ manifest }) => manifest.name).join(', ')} at ${version} are ready.`,
);
