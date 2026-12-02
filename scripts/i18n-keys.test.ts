import { describe, expect, test } from 'vitest';
import { findKeyUses, findMissingKeys } from './i18n-keys.ts';

describe('findKeyUses', () => {
  test('finds literal keys in t() calls with their line numbers', () => {
    const source = [
      "const a = t('canvas.label');",
      'label(this.t("selection.count", { count }));',
      'editor.t(`pages.title`);',
    ].join('\n');
    expect(findKeyUses(source)).toEqual([
      { key: 'canvas.label', line: 1 },
      { key: 'selection.count', line: 2 },
      { key: 'pages.title', line: 3 },
    ]);
  });

  test('ignores other functions ending in t and dynamic keys', () => {
    const source = "parseInt('3'); set('x'); split('y'); t(`tool.${name}`); t(key);";
    expect(findKeyUses(source)).toEqual([]);
  });
});

test('findMissingKeys reports keys that are not in the catalog', () => {
  const files = [{ file: 'a.ts', source: "t('known');\nt('unknown');" }];
  expect(findMissingKeys(files, { known: 'Known' })).toEqual([
    { file: 'a.ts', key: 'unknown', line: 2 },
  ]);
});
