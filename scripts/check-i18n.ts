// Fails when code passes a key to t() that locales/en.json does not define. Run: pnpm check:i18n
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findMissingKeys } from './i18n-keys.ts';

const CATALOG = 'packages/core/locales/en.json';

const catalog = JSON.parse(readFileSync(CATALOG, 'utf8')) as Record<string, unknown>;
const files = readdirSync('packages', { recursive: true, encoding: 'utf8' })
  .map((path) => join('packages', path))
  .filter((path) => /\/src\/.*\.tsx?$/.test(path) && !path.endsWith('.d.ts'))
  .filter((path) => !path.includes('node_modules'))
  .map((file) => ({ file, source: readFileSync(file, 'utf8') }));

const missing = findMissingKeys(files, catalog);
for (const { file, line, key } of missing) {
  console.error(`${file}:${line}  t('${key}') is not in ${CATALOG}`);
}
if (missing.length > 0) {
  console.error(`\n${missing.length} message key(s) missing from ${CATALOG}.`);
  process.exit(1);
}
console.log(`i18n: ${files.length} files checked, every t() key is in ${CATALOG}.`);
