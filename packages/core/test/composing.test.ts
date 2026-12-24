// A word being composed in the rich text surface, by a phone's keyboard or an input method.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Element, TextElement } from '../src';
import type { FakeElement } from './fake-dom';
import { rect } from './fixtures';
import { hello, mount, type TypingPage } from './text-helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

// Phone keyboards and input methods show a word while it is being composed, and the browser says
// when it is finished (`compositionend`). That comes after the blur when the window loses focus,
// and never to a surface taken out of the page, so the letters are stored as they come (#294).
describe('a word still being composed', () => {
  // A new text box at the end of `initial`, with "one " typed and "two" being composed.
  const composing = (initial: Element[] = []) => {
    const page = mount(initial);
    page.key('t');
    page.click(100, 200);
    page.type('one ');
    page.compose('one two');
    return page;
  };

  test('is kept by a blur before compositionend, in the one undo step of the edit', () => {
    const { editor, area, elements } = composing();
    area()?.dispatch({ type: 'blur' });
    expect(area()?.hidden).toBe(true);
    expect(elements()).toMatchObject([{ text: 'one two' }]);
    expect(editor.undo()).toBe(true);
    expect(elements()).toHaveLength(0);
    expect(editor.undo()).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(elements()).toMatchObject([{ text: 'one two' }]);
  });

  test('is enough to keep a new text box', () => {
    const { key, click, compose, area, elements } = mount();
    key('t');
    click(100, 200);
    compose('one');
    area()?.dispatch({ type: 'blur' });
    expect(elements()).toMatchObject([{ text: 'one' }]);
  });

  test('is kept when the editor ends the edit itself, or is destroyed', () => {
    const first = composing([hello()]);
    first.editor.editText('hello');
    expect(first.added()).toMatchObject({ text: 'one two' });

    const second = composing();
    const sent: Element[][] = [];
    second.editor.on('change', ({ document }) => sent.push(document.elements as Element[]));
    second.editor.destroy();
    expect(sent.at(-1)).toMatchObject([{ text: 'one two' }]);
  });

  test('a compositionend that arrives after the edit changes nothing', () => {
    // Typing in this list would number its items again.
    const { editor, area } = composing([hello({ text: '1. one\n1. two' })]);
    area()?.dispatch({ type: 'blur' });
    const ended = editor.getDocument();
    area()?.dispatch({ type: 'compositionend' });
    expect(area()?.children).toHaveLength(0);
    // Firefox sends one more input after it.
    area()?.dispatch({ type: 'input', inputType: 'insertCompositionText', isComposing: false });
    expect(editor.getDocument()).toBe(ended);
    // Nor when the next block is open in the surface by then.
    editor.editText('hello');
    const opened = editor.getDocument();
    area()?.dispatch({ type: 'compositionend' });
    expect(editor.getDocument()).toBe(opened);
  });

  test.each<[string, (page: TypingPage) => void]>([
    ['a blur', ({ area }) => area()?.dispatch({ type: 'blur' })],
    [
      'an undo that takes the block away',
      ({ editor }) => {
        editor.undo();
        vi.advanceTimersByTime(20);
      },
    ],
  ])('does not hold back what is typed next, after %s', (_, end) => {
    const page = composing([hello()]);
    end(page);
    expect(page.area()?.hidden).toBe(true);
    page.editor.editText('hello');
    page.type('Hello you');
    expect(page.elements()[0]).toMatchObject({ text: 'Hello you' });
  });

  test('is taken back by an undo in the middle of it, for good', () => {
    const { editor, type, compose, area, elements } = mount([hello()]);
    editor.editText('hello');
    type('Hello one ');
    compose('Hello one two');
    editor.undo();
    area()?.dispatch({ type: 'blur' });
    expect(elements()).toMatchObject([{ text: '**Hello**' }]);
    expect(editor.redo()).toBe(true);
    expect(elements()).toMatchObject([{ text: 'Hello one two' }]);
  });

  test('is one step for Ctrl + Z while typing, however long it takes', () => {
    const { editor, type, compose, area, areaKey, words, elements } = mount([hello()]);
    editor.editText('hello');
    type('Hello one ');
    vi.advanceTimersByTime(5000);
    compose('Hello one two');
    vi.advanceTimersByTime(5000);
    area()?.dispatch({ type: 'compositionend' });
    areaKey('z', { ctrlKey: true });
    expect(words()).toBe('Hello one ');
    expect(elements()).toMatchObject([{ text: 'Hello one ' }]);
    areaKey('z', { ctrlKey: true });
    expect(words()).toBe('Hello');
  });

  // The surface draws its text again, which breaks the word off without a compositionend. `texts`:
  // what is stored then, and after each Ctrl + Z.
  test.each<[string, (page: TypingPage) => unknown, string[]]>([
    [
      'formatting',
      // The word at the caret, which the tests' DOM leaves where it began.
      ({ editor }) => editor.formatText({ bold: true }),
      ['**Hello** one two', 'Hello one two', 'Hello one ', '**Hello**'],
    ],
    [
      'another text size',
      ({ editor }) => editor.setTextStyle({ fontSize: 40 }),
      ['Hello one two', 'Hello one ', '**Hello**'],
    ],
    [
      "a phone keyboard's own undo",
      ({ area }) =>
        area()?.dispatch({ type: 'beforeinput', inputType: 'historyUndo', preventDefault() {} }),
      ['Hello one ', '**Hello**'],
    ],
  ])('is kept when it is broken off by %s, as a step of its own', (_, breakOff, texts) => {
    const page = mount([hello()]);
    page.editor.editText('hello');
    page.type('Hello one ');
    vi.advanceTimersByTime(5000);
    page.compose('Hello one two');
    breakOff(page);
    vi.advanceTimersByTime(20);
    const text = () => (page.elements()[0] as TextElement).text;
    const seen = [text()];
    while (seen.length < texts.length) {
      page.areaKey('z', { ctrlKey: true });
      seen.push(text());
    }
    expect(seen).toEqual(texts);
  });

  test('goes on when a change of the surface drew nothing again', () => {
    const { editor, area, elements } = composing();
    // It is not bold as it is, so the input method keeps the word: no new compositionstart.
    editor.formatText({ bold: false });
    const line = area()?.children[0] as FakeElement;
    line.append(line.ownerDocument.createTextNode('s'));
    area()?.dispatch({ type: 'input', inputType: 'insertCompositionText', isComposing: true });
    expect(elements()).toMatchObject([{ text: 'one twos' }]);
    // Drawing the line again would break the word off.
    expect(area()?.children[0]).toBe(line);
  });

  test('leaves nothing to redo', () => {
    const { editor, type, compose, area, areaKey, elements } = mount([hello()]);
    editor.editText('hello');
    type('Hello one ');
    areaKey('z', { ctrlKey: true });
    compose('Hello two');
    area()?.dispatch({ type: 'beforeinput', inputType: 'historyRedo', preventDefault() {} });
    expect(elements()).toMatchObject([{ text: 'Hello two' }]);
  });

  test('is not a step of the next block typed in', () => {
    const { editor, areaKey, elements } = composing([hello()]);
    editor.editText('hello');
    areaKey('z', { ctrlKey: true });
    expect(elements()).toMatchObject([{ text: '**Hello**' }, { text: 'one two' }]);
  });

  test('is kept in a plain textarea too, which is read while composing', () => {
    const { editor, root, elements } = mount([rect('r', 0, 0)]);
    editor.editText('r');
    const area = root.children.find((el) => el.tagName === 'textarea') as FakeElement & {
      value: string;
    };
    area.dispatch({ type: 'compositionstart' });
    area.value = 'two';
    area.dispatch({ type: 'input', inputType: 'insertCompositionText', isComposing: true });
    area.dispatch({ type: 'blur' });
    expect(elements()).toMatchObject([{ label: { text: 'two' } }]);
  });
});
