// Packs the packages a release publishes and checks the tarballs before anything reaches npm:
// the manifest pnpm wrote (no `workspace:` ranges, no source condition), every export target and
// bundled font present, LICENSE, NOTICE and README included, one version for all of them, and the
// tag matching it. Works out the npm dist-tag from the version (`latest`, or `beta` / `rc` for a
// pre-release) and, on GitHub Actions, writes version, dist-tag and prerelease as step outputs.
// Then installs the tarballs into an empty project with npm and imports them in
// Node (scripts/smoke-install.ts, which CI also runs with pnpm, Yarn, Bun and Deno).
//
// Run after `pnpm build`:  pnpm check:pack [--out <dir>] [--tag v0.1.0-beta.0]
// The tarballs stay in --out (default: a temporary folder) for `npm publish <tarball>`.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// In publish order: web depends on core, react on both, icons-iconify on core.
const RELEASED = ['core', 'web', 'react', 'icons-iconify'] as const;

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
const [version = ''] = versions;
if (values.tag !== undefined && values.tag !== `v${version}`) {
  fail(`tag ${values.tag} does not match the package version ${version} (expected v${version})`);
}

// npm dist-tag: a stable X.Y.Z goes to `latest`; a pre-release X.Y.Z-<id>.<n> (beta, rc…) goes to
// `<id>`, so `npm install @devella/web` keeps the last stable version. npm refuses to publish a
// pre-release without --tag.
const release = /^\d+\.\d+\.\d+(?:-([a-z]+)\.\d+)?$/.exec(version);
if (!release) fail(`version ${version} is not X.Y.Z or X.Y.Z-<id>.<n> (e.g. 0.1.0-beta.0)`);
const distTag = release?.[1] ?? 'latest';
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `version=${version}\ndist-tag=${distTag}\nprerelease=${distTag !== 'latest'}\n`,
  );
}

if (problems.length === 0) {
  try {
    process.stdout.write(
      run('node', [join(root, 'scripts', 'smoke-install.ts'), '--dir', out, '--pm', 'npm']),
    );
  } catch (error) {
    fail(`installing or importing the tarballs failed: ${(error as Error).message}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exit(1);
}
console.log(
  `pack: ${packed.map(({ manifest }) => manifest.name).join(', ')} at ${version} are ready (npm dist-tag ${distTag}).`,
);
