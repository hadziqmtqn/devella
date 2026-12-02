import { describe, expect, test } from 'vitest';
import { createTranslator, englishMessages } from '../src/i18n';

const selection = {
  'selection.count': { one: '{count} element selected', other: '{count} elements selected' },
};

describe('createTranslator', () => {
  test('defaults to the bundled English catalog', () => {
    expect(createTranslator()('canvas.label')).toBe('Notes canvas');
  });

  test('fills {placeholder} params and leaves unknown ones as written', () => {
    const t = createTranslator({ messages: { greet: 'Hi {name}, page {page} of {total}' } });
    expect(t('greet', { name: 'Ana', page: 2 })).toBe('Hi Ana, page 2 of {total}');
  });

  test('formats number params for the locale', () => {
    const msg = { pages: '{n} pages' };
    expect(createTranslator({ messages: msg })('pages', { n: 1200 })).toBe('1,200 pages');
    expect(createTranslator({ locale: 'de', messages: msg })('pages', { n: 1200 })).toBe(
      '1.200 pages',
    );
  });

  test('picks the plural form from count with Intl.PluralRules', () => {
    const t = createTranslator({ messages: selection });
    expect(t('selection.count', { count: 1 })).toBe('1 element selected');
    expect(t('selection.count', { count: 3 })).toBe('3 elements selected');
    expect(t('selection.count', { count: 0 })).toBe('0 elements selected');
  });

  test('uses the plural categories of the locale, falling back to other', () => {
    const t = createTranslator({
      locale: 'pl',
      messages: {
        files: {
          one: '{count} plik',
          few: '{count} pliki',
          many: '{count} plików',
          other: '{count}',
        },
      },
    });
    expect(t('files', { count: 1 })).toBe('1 plik');
    expect(t('files', { count: 3 })).toBe('3 pliki');
    expect(t('files', { count: 5 })).toBe('5 plików');

    const onlyOther = createTranslator({
      locale: 'pl',
      messages: { files: { other: 'x{count}' } },
    });
    expect(onlyOther('files', { count: 3 })).toBe('x3');
  });

  test('messages override English; missing keys fall back to English, then to the key', () => {
    const t = createTranslator({ locale: 'id', messages: { 'other.key': 'Lain' } });
    expect(t('canvas.label')).toBe('Notes canvas');
    expect(t('other.key')).toBe('Lain');
    expect(t('no.such.key')).toBe('no.such.key');

    const translated = createTranslator({ locale: 'id', messages: { 'canvas.label': 'Kanvas' } });
    expect(translated('canvas.label')).toBe('Kanvas');
  });

  test('an invalid locale falls back to English instead of throwing', () => {
    const t = createTranslator({ locale: 'not a locale!' });
    expect(t('canvas.label')).toBe('Notes canvas');
  });
});

test('every English message is a string or has an "other" form', () => {
  for (const [key, message] of Object.entries(englishMessages)) {
    const ok = typeof message === 'string' || typeof message.other === 'string';
    expect(ok, key).toBe(true);
  }
});
