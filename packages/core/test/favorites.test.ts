import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  FAVORITES_MAX,
  loadDocument,
  normalizeFavorites,
  validateDocument,
  withFavorite,
  withoutFavorite,
} from '../src';
import { fakeContainer } from './fake-dom';

const mount = (favColors?: string[]) =>
  createEditor(fakeContainer().container, {
    document: { ...createEmptyDocument('Test'), ...(favColors ? { favColors } : {}) },
    toolbar: false,
  });

const hex = (i: number) => `#${i.toString(16).padStart(6, '0')}`;

describe('favourite colour list', () => {
  test('six-digit hex in lower case, each once, newest last, at most 24', () => {
    expect(normalizeFavorites(['#AABBCC', 'red', '#abc', 3, '#112233', '#aabbcc'])).toEqual([
      '#112233',
      '#aabbcc',
    ]);
    const many = Array.from({ length: 30 }, (_, i) => hex(i));
    expect(normalizeFavorites(many)).toEqual(many.slice(-FAVORITES_MAX));
  });

  test('saving moves a colour to the end; removing drops it', () => {
    expect(withFavorite(['#111111', '#222222'], '#111111')).toEqual(['#222222', '#111111']);
    expect(withFavorite(['#111111'], 'not a colour')).toEqual(['#111111']);
    expect(withoutFavorite(['#111111', '#222222'], '#111111')).toEqual(['#222222']);
  });
});

describe('favColors in the document', () => {
  test('optional, and validated as a list of strings', () => {
    expect(() => validateDocument(createEmptyDocument('Test'))).not.toThrow();
    expect(() =>
      validateDocument({ ...createEmptyDocument('Test'), favColors: ['#123456'] }),
    ).not.toThrow();
    expect(() =>
      validateDocument({ ...createEmptyDocument('Test'), favColors: '#123456' }),
    ).toThrow();
  });

  test('loading tidies a hand-edited list', () => {
    const doc = loadDocument({
      ...createEmptyDocument('Test'),
      favColors: ['#ABCDEF', 'blue', '#abcdef'],
    });
    expect(doc.favColors).toEqual(['#abcdef']);
    expect(loadDocument(createEmptyDocument('Test')).favColors).toBeUndefined();
  });
});

describe('favourite colour commands', () => {
  test('add saves to the document; adding again reports it was there', () => {
    const editor = mount();
    expect(editor.getFavoriteColors()).toEqual([]);
    expect(editor.addFavoriteColor('#9B7BFF')).toEqual({ added: true, color: '#9b7bff' });
    expect(editor.getDocument().favColors).toEqual(['#9b7bff']);
    expect(editor.addFavoriteColor('#9b7bff')).toEqual({ added: false, color: '#9b7bff' });
    expect(editor.addFavoriteColor('nope')).toEqual({ added: false, color: null });
    expect(editor.getFavoriteColors()).toEqual(['#9b7bff']);
  });

  test('the 25th favourite drops the oldest', () => {
    const editor = mount(Array.from({ length: FAVORITES_MAX }, (_, i) => hex(i)));
    editor.addFavoriteColor('#ffffff');
    const list = editor.getFavoriteColors();
    expect(list).toHaveLength(FAVORITES_MAX);
    expect(list[0]).toBe(hex(1));
    expect(list.at(-1)).toBe('#ffffff');
  });

  test('add and remove are each one undo step', () => {
    const editor = mount(['#111111']);
    editor.addFavoriteColor('#222222');
    expect(editor.removeFavoriteColor('#111111')).toBe(true);
    expect(editor.removeFavoriteColor('#111111')).toBe(false);
    expect(editor.getFavoriteColors()).toEqual(['#222222']);
    editor.undo();
    expect(editor.getFavoriteColors()).toEqual(['#111111', '#222222']);
    editor.undo();
    expect(editor.getFavoriteColors()).toEqual(['#111111']);
    editor.redo();
    expect(editor.getFavoriteColors()).toEqual(['#111111', '#222222']);
  });
});
