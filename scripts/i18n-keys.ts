/** A `t('key')` call found in source code. */
export interface KeyUse {
  key: string;
  line: number;
}

// t('key'), this.t("key"), editor.t(`key`): a call named exactly `t` with a literal first argument.
const CALL = /\bt\(\s*(['"`])([^'"`\\]*)\1/g;

/** Finds the literal keys passed to `t()` in one file. Template literals with `${…}` are skipped. */
export function findKeyUses(source: string): KeyUse[] {
  const uses: KeyUse[] = [];
  for (const match of source.matchAll(CALL)) {
    const key = match[2] ?? '';
    if (key.includes('${')) continue;
    const line = source.slice(0, match.index).split('\n').length;
    uses.push({ key, line });
  }
  return uses;
}

export interface MissingKey extends KeyUse {
  file: string;
}

/** Lists every `t()` key in `files` that the catalog does not define. */
export function findMissingKeys(
  files: { file: string; source: string }[],
  catalog: Record<string, unknown>,
): MissingKey[] {
  return files.flatMap(({ file, source }) =>
    findKeyUses(source)
      .filter(({ key }) => !Object.hasOwn(catalog, key))
      .map((use) => ({ file, ...use })),
  );
}
