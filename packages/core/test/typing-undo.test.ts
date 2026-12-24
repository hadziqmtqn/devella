// What an edit leaves to undo and redo (#297): one step for a real change, nothing when it ends
// with the text it began with.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Element, TodoElement } from '../src';
import type { FakeElement } from './fake-dom';
import { line, note, rect, table, todo } from './fixtures';
import { hello, mount, type TypingPage } from './text-helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** An editor with a page added and undone: there is something to redo, nothing to undo. */
function undone(initial: Element[]) {
  const page = mount(initial);
  page.editor.addSheet();
  page.editor.undo();
  return page;
}

const history = ({ editor }: TypingPage) => ({ undo: editor.canUndo(), redo: editor.canRedo() });
const kept = { undo: false, redo: true };

/** The textarea of the blocks with plain text. */
const textarea = ({ root }: TypingPage) =>
  root.children.find((el) => el.tagName === 'textarea') as FakeElement & { value: string };

function typePlain(page: TypingPage, value: string) {
  const area = textarea(page);
  area.value = value;
  area.dispatch({ type: 'input' });
}

const text = (id: string, extra = {}) => hello({ id, text: 'Hello', ...extra });
const list = () => todo('td', 100, 100, 'Plan', [['Milk', false]]);
const picture = (id: string): Element => ({
  ...{ id, type: 'image', assetId: 'asset', parentId: null, x: 0, y: 0, z: 0 },
  ...{ width: 200, height: 100, rotation: 0, locked: false },
});
const items = (page: TypingPage) =>
  (page.elements().find((el) => el.type === 'todo') as TodoElement).items.map((item) => item.text);

describe('an edit that ends with the text it began with', () => {
  test.each<[string, Element, string]>([
    ['a text box', text('el'), 'Hello'],
    ['a sticky note', note('el', 0, 0, 'Hello'), 'Hello'],
    ['an empty sticky note', note('el', 0, 0, ''), ''],
  ])('leaves nothing to undo, and what could be redone: %s', (_, element, words) => {
    const page = undone([element]);
    const before = page.editor.getDocument();
    page.editor.editText('el');
    page.type(`${words}x`);
    expect(history(page)).toEqual({ undo: true, redo: false });
    page.type(words);
    page.areaKey('Escape');
    expect(history(page)).toEqual(kept);
    expect(page.editor.getDocument()).toBe(before);
    page.editor.redo();
    expect(page.editor.getDocument().sheets).toHaveLength(1);
  });

  test.each<[string, Element, (page: TypingPage) => void]>([
    ["a shape's first label", rect('el', 0, 0), ({ editor }) => editor.editText('el')],
    ["a line's first label", line('el', 0, 0, 90, 90), ({ editor }) => editor.editText('el')],
    ["a picture's first caption", picture('el'), ({ editor }) => editor.editText('el')],
    ['a table cell', table('el', 0, 0), ({ editor }) => editor.editTableCell('el', 1, 0)],
    ['a to-do line', { ...list(), id: 'el' }, ({ editor }) => editor.editText('el', 0)],
    ['a to-do title', { ...list(), id: 'el' }, ({ editor }) => editor.editText('el', 'title')],
  ])('the same in a plain textarea: %s', (_, element, start) => {
    const page = undone([element]);
    const before = page.editor.getDocument();
    start(page);
    const words = textarea(page).value;
    typePlain(page, `${words}x`);
    expect(history(page)).toEqual({ undo: true, redo: false });
    typePlain(page, words);
    textarea(page).dispatch({ type: 'blur' });
    expect(history(page)).toEqual(kept);
    expect(page.editor.getDocument()).toBe(before);
  });

  test('the same when Enter started a to-do item that is left empty', () => {
    const page = undone([list()]);
    page.editor.editText('td', 0);
    typePlain(page, 'Milk\n');
    expect(items(page)).toEqual(['Milk', '']);
    textarea(page).dispatch({ type: 'blur' });
    expect(items(page)).toEqual(['Milk']);
    expect(history(page)).toEqual(kept);
  });

  test('the same when a word is started and cancelled while it is composed', () => {
    const page = undone([text('el', { text: 'one ' })]);
    page.editor.editText('el');
    page.compose('one two');
    expect(history(page)).toEqual({ undo: true, redo: false });
    page.compose('one ');
    page.area()?.dispatch({ type: 'compositionend' });
    page.areaKey('Escape');
    expect(history(page)).toEqual(kept);
  });

  test('the same when Ctrl + Z in the text took the letters back', () => {
    const page = undone([text('el')]);
    page.editor.editText('el');
    page.type('Hello you');
    page.areaKey('z', { ctrlKey: true });
    page.areaKey('Escape');
    expect(history(page)).toEqual(kept);
  });

  // `=` is stored as `\=` once it is typed; a host may have written it without.
  test('keeps its Markdown as it was, however that is written', () => {
    const page = undone([text('el', { text: '1 = 1' })]);
    const before = page.editor.getDocument();
    page.editor.editText('el');
    page.type('1 = 10');
    expect(page.elements()).toMatchObject([{ text: '1 \\= 10' }]);
    page.type('1 = 1');
    page.areaKey('Escape');
    expect(history(page)).toEqual(kept);
    expect(page.editor.getDocument()).toBe(before);
  });

  test('a table cell left with Tab is an edit of its own', () => {
    const page = undone([table('tb', 0, 0)]);
    page.editor.editTableCell('tb', 1, 0);
    typePlain(page, 'col0x');
    typePlain(page, 'col0');
    textarea(page).dispatch({
      ...{ type: 'keydown', key: 'Tab', shiftKey: false, ctrlKey: false, metaKey: false },
      ...{ altKey: false, isComposing: false, stopPropagation() {}, preventDefault() {} },
    });
    expect(textarea(page).value).toBe('int');
    expect(history(page)).toEqual(kept);
    typePlain(page, 'text');
    textarea(page).dispatch({ type: 'blur' });
    expect(page.editor.undo()).toBe(true);
    expect(history(page).undo).toBe(false);
  });
});

describe('a new block left empty', () => {
  test.each<[string, string[]]>([
    ['nothing typed', []],
    ['a letter typed and deleted', ['x', '']],
  ])('a text box goes, and what could be redone stays: %s', (_, typed) => {
    const page = undone([]);
    page.key('t');
    page.click(100, 200);
    for (const value of typed) page.type(value);
    page.areaKey('Escape');
    expect(page.elements()).toEqual([]);
    expect(page.editor.getSelection()).toEqual([]);
    expect(history(page)).toEqual(kept);
  });

  test.each<[string, string[]]>([
    ['nothing typed', []],
    ['a letter typed and deleted', ['x', '']],
  ])('an item from "+ Add task" too: %s', (_, typed) => {
    const page = undone([list()]);
    page.editor.addTodoItem('td', { edit: true });
    for (const value of typed) typePlain(page, value);
    textarea(page).dispatch({ type: 'blur' });
    expect(items(page)).toEqual(['Milk']);
    expect(history(page)).toEqual(kept);
  });

  test('"+ Add task" leaves the other empty items alone', () => {
    const page = undone([todo('td', 100, 100, 'Plan', [['', false]])]);
    page.editor.addTodoItem('td', { edit: true });
    textarea(page).dispatch({ type: 'blur' });
    expect(items(page)).toEqual(['']);
    expect(history(page)).toEqual(kept);
  });

  // The edit stays open then, on the item that has its place now.
  test.each<[string, number, (editor: TypingPage['editor']) => void, string[]]>([
    ['undone', 0, (editor) => editor.undo(), ['', 'Milk']],
    ['undone, with a task in its place', 1, (editor) => editor.undo(), ['', 'Milk']],
    [
      'undone, and the step before it too',
      0,
      (editor) => {
        editor.undo();
        editor.undo();
      },
      ['', 'Milk', 'Eggs'],
    ],
    [
      'gone with a document loaded over it',
      0,
      (editor) => editor.load(structuredClone(editor.getDocument())),
      ['', '', 'Milk'],
    ],
  ])('no older empty item goes in place of an added one that is %s', (_, index, change, left) => {
    const lines: [string, boolean][] = ['', 'Milk', 'Eggs'].map((words) => [words, false]);
    const page = mount([todo('td', 100, 100, 'Plan', lines)]);
    page.editor.removeTodoItem('td', 2);
    page.editor.addTodoItem('td', { index, edit: true });
    expect(items(page)).toEqual(['', '', 'Milk']);
    change(page.editor);
    const before = history(page);
    textarea(page).dispatch({ type: 'blur' });
    expect(items(page)).toEqual(left);
    expect(history(page)).toEqual(before);
  });
});

describe('an edit with a real change', () => {
  test('is one undo step, and nothing is left to redo', () => {
    const page = undone([text('el')]);
    page.editor.editText('el');
    for (const value of ['Hellox', 'Hello', 'Hello y', 'Hello you']) page.type(value);
    page.areaKey('Escape');
    expect(history(page)).toEqual({ undo: true, redo: false });
    page.editor.undo();
    expect(page.elements()).toMatchObject([{ text: 'Hello' }]);
    expect(history(page)).toEqual(kept);
    page.editor.redo();
    expect(page.elements()).toMatchObject([{ text: 'Hello you' }]);
  });
});

// A text size picked while typing is a step of its own, and typing goes on in a new one. The
// blocks after each undo, newest first.
describe('an edit of several steps', () => {
  const bigger = ({ editor }: TypingPage) => editor.setTextStyle({ fontSize: 40 });
  const steps = (page: TypingPage, read: () => unknown) => {
    const seen = [read()];
    while (page.editor.undo()) seen.push(read());
    return seen;
  };
  const texts = (page: TypingPage) => () =>
    page.elements().map((el) => (el.type === 'text' ? `${el.text}, ${el.style.fontSize} px` : ''));

  test('a letter deleted after another step stays deleted', () => {
    const page = undone([text('el')]);
    page.editor.editText('el');
    page.type('Hellox');
    bigger(page);
    page.type('Hello');
    page.areaKey('Escape');
    expect(steps(page, texts(page))).toEqual([
      ['Hello, 40 px'],
      ['Hellox, 40 px'],
      ['Hellox, 20 px'],
      ['Hello, 20 px'],
    ]);
  });

  test('a letter typed and deleted after another step leaves only that step', () => {
    const page = undone([text('el')]);
    page.editor.editText('el');
    bigger(page);
    page.type('Hellox');
    page.type('Hello');
    page.areaKey('Escape');
    expect(steps(page, texts(page))).toEqual([['Hello, 40 px'], ['Hello, 20 px']]);
  });

  test.each<[string, (page: TypingPage) => void]>([
    [
      'letter, size, letter deleted',
      (page) => {
        page.type('x');
        bigger(page);
        page.type('');
      },
    ],
    [
      'size, letter, letter deleted',
      (page) => {
        bigger(page);
        page.type('x');
        page.type('');
      },
    ],
  ])('a new text box left empty goes: %s', (_, type) => {
    const page = mount();
    page.key('t');
    page.click(100, 200);
    type(page);
    page.areaKey('Escape');
    expect(page.elements()).toEqual([]);
    // Undo brings it back, and in the end it was never made.
    expect(page.editor.undo()).toBe(true);
    expect(page.elements()).toHaveLength(1);
    expect(steps(page, () => page.elements().length).at(-1)).toBe(0);
  });

  test('a new to-do item left empty goes', () => {
    const page = mount([list()]);
    page.editor.addTodoItem('td', { edit: true });
    typePlain(page, 'x');
    bigger(page);
    typePlain(page, '');
    textarea(page).dispatch({ type: 'blur' });
    expect(steps(page, () => items(page))).toEqual([
      ['Milk'],
      ['Milk', 'x'],
      ['Milk', 'x'],
      ['Milk'],
    ]);
  });
});
