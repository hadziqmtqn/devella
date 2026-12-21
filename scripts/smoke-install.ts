// Installs the packed tarballs into an empty project with one package manager, the way a user
// would, and imports every published package in that package manager's runtime. Before the first
// publish none of them is on npm, so every @devella package, including the ones the others
// depend on, is pinned to its tarball (overrides for npm and Bun, pnpm's overrides, Yarn's
// resolutions).
//
//   node scripts/smoke-install.ts --dir <folder with the .tgz files> [--pm npm|pnpm|yarn|bun|deno]
//
// Deno installs with npm here (a local tarball has no `npm:` specifier before the publish) and
// then runs the smoke test itself, resolving through node_modules as a Deno project does.
// Yarn runs in its default Plug'n'Play mode, so a missing dependency declaration fails here.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const MANAGERS = ['npm', 'pnpm', 'yarn', 'bun', 'deno'] as const;
type Manager = (typeof MANAGERS)[number];

const { values } = parseArgs({
  options: { dir: { type: 'string' }, pm: { type: 'string', default: 'npm' } },
});
if (values.dir === undefined) throw new Error('--dir <folder with the .tgz files> is required');
const pm = values.pm as Manager;
if (!MANAGERS.includes(pm)) throw new Error(`--pm must be one of ${MANAGERS.join(', ')}`);

const dir = resolve(values.dir);
const tarballs: Record<string, string> = {};
for (const file of readdirSync(dir)) {
  const match = /^devella-(core|web|react|icons-iconify)-.+\.tgz$/.exec(file);
  if (match) tarballs[`@devella/${match[1]}`] = `file:${join(dir, file)}`;
}
if (Object.keys(tarballs).length === 0) throw new Error(`no devella-*.tgz in ${dir}`);
const withReact = '@devella/react' in tarballs;
const withIconify = '@devella/icons-iconify' in tarballs;

const project = mkdtempSync(join(tmpdir(), `devella-smoke-${pm}-`));
const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  execFileSync(command, args, {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const manifest = {
  private: true,
  type: 'module',
  dependencies: {
    ...tarballs,
    ...(withReact ? { react: '^19.0.0', 'react-dom': '^19.0.0' } : {}),
  },
  overrides: tarballs,
  resolutions: tarballs,
};
writeFileSync(join(project, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
// pnpm reads overrides from its workspace file.
const overrides = Object.entries(tarballs).map(([name, spec]) => `  '${name}': '${spec}'`);
writeFileSync(join(project, 'pnpm-workspace.yaml'), `overrides:\n${overrides.join('\n')}\n`);

// Core runs without a DOM. The web package must import cleanly outside a browser too, and the
// React component renders its empty <div> on the server.
writeFileSync(
  join(project, 'smoke.js'),
  [
    "import { createEmptyDocument, loadDocument, SCHEMA_VERSION } from '@devella/core';",
    "import { TAG_NAME } from '@devella/web';",
    "const doc = loadDocument(JSON.parse(JSON.stringify(createEmptyDocument('Smoke'))));",
    "if (doc.schemaVersion !== SCHEMA_VERSION) throw new Error('schemaVersion mismatch');",
    "if (TAG_NAME !== 'devella-canvas') throw new Error('unexpected tag name');",
    ...(withReact
      ? [
          "const { createElement } = await import('react');",
          "const { renderToString } = await import('react-dom/server');",
          "const { DevellaCanvas } = await import('@devella/react');",
          'const html = renderToString(createElement(DevellaCanvas, { id: "smoke" }));',
          `if (!html.startsWith('<div id="smoke"')) throw new Error(\`unexpected server HTML: \${html}\`);`,
        ]
      : []),
    ...(withIconify
      ? [
          "const { iconifySource } = await import('@devella/icons-iconify');",
          "if (iconifySource().online !== 'api.iconify.design') throw new Error('unexpected Iconify host');",
        ]
      : []),
    `console.log('smoke (${pm}): imported ${Object.keys(tarballs).join(', ')}; schema', SCHEMA_VERSION);`,
    '',
  ].join('\n'),
);

const noAudit = ['--no-audit', '--no-fund'];
try {
  if (pm === 'npm' || pm === 'deno') run('npm', ['install', ...noAudit]);
  else if (pm === 'pnpm') run('pnpm', ['install']);
  // A CI environment makes Yarn refuse to write the lockfile a fresh project needs.
  else if (pm === 'yarn') run('yarn', ['install'], { YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' });
  else run('bun', ['install']);

  const smoke: Record<Manager, [string, string[]]> = {
    npm: ['node', ['smoke.js']],
    pnpm: ['node', ['smoke.js']],
    yarn: ['yarn', ['node', 'smoke.js']],
    bun: ['bun', ['smoke.js']],
    deno: ['deno', ['run', '--allow-read', '--allow-env', 'smoke.js']],
  };
  const [command, args] = smoke[pm];
  process.stdout.write(run(command, args));
} finally {
  rmSync(project, { recursive: true, force: true });
}
