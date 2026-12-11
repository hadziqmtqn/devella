// The format bubble and shortcuts (#21): which keys format what, what the toggles set, the page
// names the link box suggests, and what the bubble holds and calls.

import { describe, expect, test, vi } from 'vitest';
import { createEditor, createTranslator, type Editor } from '../src';
import type { Document } from '../src/model';
import { keyDeletion } from '../src/richtext/edit';
import {
  formatSelection,
  headingToggle,
  type TextFormat,
  type TextFormatState,
  toggledFormat,
  wordsIn,
} from '../src/richtext/format';
import { linkSuggestions, pageLinkSuggestions } from '../src/richtext/links';
import { parseRichText, serializeRichText } from '../src/richtext/markdown';
import { textAction } from '../src/shortcuts/text';
import type { BarButton, BarEntry, BarField } from '../src/ui/bubble/model';
import { placeBubble } from '../src/ui/bubble/place';
import { activeSize, formatEntries } from '../src/ui/format-bubble/entries';
import { fakeContainer } from './fake-dom';
import { rect, textBox } from './fixtures';

const t = createTranslator();
const at = (block: number, offset: number) => ({ block, offset });
const range = (a: [number, number], b: [number, number]) => ({ start: at(...a), end: at(...b) });

const plain: TextFormatState = {
  bold: false,
  underline: false,
  link: null,
  highlight: null,
  list: 'none',
  heading: null,
};

const key = (
  k: string,
  mods: Partial<Record<'ctrl' | 'meta' | 'shift' | 'alt', boolean>> = {},
  code?: string,
) => ({
  key: k,
  code,
  ctrlKey: !!mods.ctrl,
  metaKey: !!mods.meta,
  shiftKey: !!mods.shift,
  altKey: !!mods.alt,
});

describe('the format shortcuts', () => {
  test('Ctrl/Cmd + B, U and K', () => {
    expect(textAction(key('b', { ctrl: true }))).toBe('bold');
    expect(textAction(key('B', { meta: true }))).toBe('bold');
    expect(textAction(key('u', { ctrl: true }))).toBe('underline');
    expect(textAction(key('k', { meta: true }))).toBe('link');
  });

  test('Ctrl/Cmd + Shift + 7 and 8, by the key or what it types on any layout', () => {
    expect(textAction(key('&', { ctrl: true, shift: true }, 'Digit7'))).toBe('numbered');
    expect(textAction(key('7', { meta: true, shift: true }))).toBe('numbered');
    expect(textAction(key('*', { ctrl: true, shift: true }, 'Digit8'))).toBe('bulleted');
  });

  test('modifiers must match exactly', () => {
    expect(textAction(key('b'))).toBeUndefined();
    expect(textAction(key('b', { ctrl: true, shift: true }))).toBeUndefined();
    expect(textAction(key('b', { ctrl: true, alt: true }))).toBeUndefined();
    expect(textAction(key('7', { ctrl: true }, 'Digit7'))).toBeUndefined();
    expect(textAction(key('c', { ctrl: true }))).toBeUndefined();
  });
});

describe('format toggles', () => {
  test('bold and underline flip; a list style goes back to none when every line has it', () => {
    expect(toggledFormat('bold', plain)).toEqual({ bold: true });
    expect(toggledFormat('bold', { ...plain, bold: true })).toEqual({ bold: false });
    expect(toggledFormat('underline', plain)).toEqual({ underline: true });
    expect(toggledFormat('numbered', plain)).toEqual({ list: 'number' });
    expect(toggledFormat('numbered', { ...plain, list: 'number' })).toEqual({ list: 'none' });
    expect(toggledFormat('bulleted', { ...plain, list: 'number' })).toEqual({ list: 'bullet' });
    expect(toggledFormat('bulleted', { ...plain, list: null })).toEqual({ list: 'bullet' });
  });

  test('a size button makes a heading, or plain text again', () => {
    expect(headingToggle('XL', plain)).toEqual({ heading: 'XL' });
    expect(headingToggle('XL', { ...plain, heading: 'XL' })).toEqual({ heading: null });
  });

  test('the size shown: the heading, or the block’s own size', () => {
    expect(activeSize(plain, 24)).toBe('M');
    expect(activeSize({ ...plain, heading: 'L' }, 24)).toBe('L');
    expect(activeSize(plain, 20)).toBeNull();
  });
});

describe('formatting a selection while typing', () => {
  const text = parseRichText('Pack the tent\nand **go**');

  test('the words of a selection, across lines', () => {
    expect(wordsIn(text, range([0, 5], [0, 8]))).toBe('the');
    expect(wordsIn(text, range([0, 9], [1, 3]))).toBe('tent\nand');
    expect(wordsIn(text, range([1, 3], [0, 9]))).toBe('tent\nand');
  });

  test('marks on a caret take the word around it; the selection is kept', () => {
    const done = formatSelection(text, range([0, 10], [0, 10]), { bold: true }, 24);
    expect(serializeRichText(done?.edit.text ?? [])).toBe('Pack the **tent**\nand **go**');
    expect(done?.keep).toEqual(range([0, 10], [0, 10]));
  });

  test('a link on no words gets the page name as its words', () => {
    const empty = parseRichText('see ');
    const done = formatSelection(empty, range([0, 4], [0, 4]), { link: '#Packing list' }, 24);
    expect(serializeRichText(done?.edit.text ?? [])).toBe('see [Packing list](#Packing%20list)');
    expect(done?.keep).toBeUndefined();
    expect(done?.edit.caret).toEqual(at(0, 16));
  });

  test('a format that may not be one changes nothing', () => {
    const bad: TextFormat = { link: 'javascript:alert(1)' };
    expect(formatSelection(text, range([0, 0], [0, 4]), bad, 24)).toBeNull();
  });

  test('Backspace and Delete the browser would get wrong', () => {
    expect(keyDeletion(text, range([0, 2], [0, 4]), true)).toBeUndefined();
    expect(serializeRichText(keyDeletion(text, range([0, 9], [1, 4]), true)?.text ?? [])).toBe(
      'Pack the **go**',
    );
    expect(serializeRichText(keyDeletion(text, range([1, 0], [1, 0]), true)?.text ?? [])).toBe(
      'Pack the tentand **go**',
    );
    expect(keyDeletion(text, range([1, 6], [1, 6]), false)).toBeNull();
  });
});

describe('page names in the link box', () => {
  const names = ['Page 1', 'Packing list', 'Ideas', 'page 1', ' ', 'Shopping: packs'];

  test('every page while nothing (or #) is typed, without repeats or blank names', () => {
    expect(linkSuggestions(names, '')).toEqual([
      '#Page 1',
      '#Packing list',
      '#Ideas',
      '#Shopping: packs',
    ]);
    expect(linkSuggestions(names, '#')).toHaveLength(4);
  });

  test('names that start with the words first, then those that contain them', () => {
    expect(linkSuggestions(names, '#pack')).toEqual(['#Packing list', '#Shopping: packs']);
    expect(linkSuggestions(names, 'pa')).toEqual(['#Page 1', '#Packing list', '#Shopping: packs']);
  });

  test('a name typed in full, and addresses, get none', () => {
    expect(linkSuggestions(names, '#ideas')).toEqual([]);
    expect(linkSuggestions(names, 'example.com')).toEqual([]);
    expect(linkSuggestions(names, 'https://pa')).toEqual([]);
  });

  test('at most eight, in page order', () => {
    const many = Array.from({ length: 12 }, (_, i) => `Day ${i + 1}`);
    expect(linkSuggestions(many, '')).toHaveLength(8);
    const sheet = (id: string, name: string, order: number) => ({ id, name, order }) as never;
    const doc = {
      sheets: [sheet('b', 'Second', 1), sheet('a', 'First', 0)],
    } as unknown as Document;
    expect(pageLinkSuggestions(doc, '')).toEqual(['#First', '#Second']);
  });
});

describe('the format bubble', () => {
  const setup = (state: Partial<TextFormatState> = {}, baseSize = 24) => {
    const formatText = vi.fn(() => true);
    const done = vi.fn();
    const editor = {
      formatText,
      getDocument: () => ({ sheets: [{ id: 'p', name: 'Plans', order: 0 }] }),
    } as unknown as Editor;
    const entries = formatEntries({
      editor,
      t,
      mac: false,
      state: { ...plain, ...state },
      baseSize,
      done,
    });
    const find = <E extends BarEntry>(id: string) =>
      entries.find((e) => e !== 'sep' && e.id === id) as E;
    return { entries, formatText, done, find };
  };

  test('sizes, marks and link, highlighter colours, in three groups', () => {
    const { entries } = setup();
    expect(entries.map((e) => (e === 'sep' ? '|' : e.id))).toEqual([
      'size-S',
      'size-M',
      'size-L',
      'size-XL',
      '|',
      'bold',
      'underline',
      'link',
      '|',
      'highlight-yellow',
      'highlight-pink',
      'highlight-green',
      'highlight-purple',
      'highlight-orange',
      'highlight-none',
    ]);
  });

  test('labels name the block’s own size as plain text, and the shortcuts', () => {
    const { find } = setup();
    // The sizes read as their px, as in the prototype.
    expect(find<BarButton>('size-M').label).toBe('Normal text (24)');
    expect(find<BarButton>('size-M').face).toEqual({ text: '24' });
    expect(find<BarButton>('size-M').pressed).toBe(true);
    expect(find<BarButton>('size-XL').label).toBe('Heading 44');
    expect(find<BarButton>('size-XL').face).toEqual({ text: '44' });
    expect(find<BarButton>('bold').label).toBe('Bold (Ctrl+B)');
    expect(find<BarField>('link').label).toBe('Link (Ctrl+K)');
  });

  test('buttons call the format commands with the toggled format', () => {
    const { find, formatText } = setup({ bold: true, highlight: '#ffc2d4' });
    find<BarButton>('bold').run();
    find<BarButton>('size-L').run();
    find<BarButton>('highlight-pink').run();
    find<BarButton>('highlight-green').run();
    find<BarButton>('highlight-none').run();
    expect(formatText.mock.calls).toEqual([
      [{ bold: false }],
      [{ heading: 'L' }],
      [{ highlight: null }],
      [{ highlight: '#bfeedd' }],
      [{ highlight: null }],
    ]);
  });

  test('the link field applies or removes the link, suggests pages, and hands typing back', () => {
    const { find, formatText, done } = setup({ link: 'https://example.com/' });
    const link = find<BarField>('link');
    expect(link.pressed).toBe(true);
    expect(link.value).toBe('https://example.com/');
    expect(link.suggest?.('#p')).toEqual(['#Plans']);
    link.apply(' #Plans ');
    link.apply('');
    link.cancel?.();
    expect(formatText.mock.calls).toEqual([[{ link: '#Plans' }], [{ link: null }]]);
    expect(done).toHaveBeenCalledTimes(3);
  });

  test('it sits just above the words, or below them when there is no room', () => {
    const host = { width: 800, height: 600 };
    const size = { width: 200, height: 40 };
    const box = { x: 300, y: 300, width: 100, height: 20 };
    expect(placeBubble({ box, size, host, top: 8, gap: 10 })).toEqual({ x: 250, y: 250 });
    expect(placeBubble({ box: { ...box, y: 30 }, size, host, top: 8, gap: 10 })).toEqual({
      x: 250,
      y: 60,
    });
  });
});

describe('the selection API the format bubble shows from', () => {
  const docWith = (elements: Document['elements']): Document => ({
    schemaVersion: 2,
    id: 'doc_format',
    title: 'Format',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  });

  test('a selection only while rich text is typed; focusText needs one too', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, {
      document: docWith([textBox('t', 0, 0, 'hi there'), rect('r', 300, 0)]),
    });
    expect(editor.getTextSelection()).toBeNull();
    expect(editor.focusText()).toBe(false);
    editor.editText('t');
    expect(editor.getTextSelection()).toMatchObject({ id: 't', collapsed: true, text: '' });
    expect(editor.focusText()).toBe(true);
    // A shape's label is plain text: no format bubble there.
    editor.editText('r');
    expect(editor.getTextSelection()).toBeNull();
    editor.destroy();
  });
});
