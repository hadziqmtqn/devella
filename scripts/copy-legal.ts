// Copies the repository's LICENSE and NOTICE into the package being packed. Runs as each
// published package's prepack script, so npm tarballs carry both files without copies in git.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
for (const name of ['LICENSE', 'NOTICE']) {
  copyFileSync(join(root, name), name);
}
