// The change event when the user turns from the canvas to the page around it (#296): an edit still
// waiting for `changeDelay` is sent before the host can answer with another document.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor } from '../src';
import { type FakeElement, FakeEventTarget, fakeContainer, richSurface } from './fake-dom';
import { docWith } from './text-helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function mount() {
  const { container, root } = fakeContainer();
  const win = Object.assign(new FakeEventTarget(), {
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  root.ownerDocument.defaultView = win;
  Object.assign(root, { contains: (el: FakeElement) => root.descendants().includes(el) });
  const editor = createEditor(container, { document: docWith([]), toolbar: false });
  // How many blocks each document sent has.
  const sent: number[] = [];
  editor.on('change', ({ document }) => sent.push(document.elements.length));
  const svg = root.children[0] as FakeElement;
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  });
  const mouse = { pointerId: 1, button: 0, preventDefault() {} };
  return {
    ...{ editor, root, win, sent, svg },
    /** The mouse on the canvas; the window's own listeners are not called. */
    mouse: (type: string, clientX: number, clientY: number) =>
      svg.dispatch({ ...mouse, type, clientX, clientY }),
    addNote: () => editor.addBlock('note', { x: 0, y: 0 }),
    press: (...path: unknown[]) =>
      win.dispatch({ type: 'pointerdown', composedPath: () => [...path, win] }),
    key: (key: string, held: Partial<KeyboardEvent> = {}) =>
      win.dispatch({ type: 'keydown', key, ...held }),
    focusMoves: async (to: FakeElement | null) => {
      root.dispatch({ type: 'focusout', relatedTarget: to });
      await Promise.resolve();
    },
  };
}

describe('an edit still waiting', () => {
  test('is sent at a press outside the canvas, once; not at a press on it', () => {
    const { sent, svg, root, addNote, press } = mount();
    addNote();
    press(svg, root);
    expect(sent).toEqual([]);
    press();
    expect(sent).toEqual([1]);
    press();
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([1]);
  });

  test('in a closed shadow root is sent at a press next to the editor, not at one on it', () => {
    const { sent, svg, root, win, addNote } = mount();
    // <devella-canvas>, whose own root is open, in a closed root of the page's.
    const page = { getRootNode: () => root.ownerDocument };
    const canvas = { getRootNode: () => ({ mode: 'closed', host: page }) };
    const elementFromPoint = (x: number) => (x < 100 ? svg : page);
    Object.assign(root, { getRootNode: () => ({ mode: 'open', host: canvas, elementFromPoint }) });
    // All the window sees is a press on the closed root's host.
    const press = (clientX: number) =>
      win.dispatch({ type: 'pointerdown', composedPath: () => [page, win], clientX, clientY: 10 });
    addNote();
    press(50);
    expect(sent).toEqual([]);
    press(150);
    expect(sent).toEqual([1]);
  });

  test("is sent at a shortcut, which may be the host's; not at other keys or a key held down", () => {
    const { sent, addNote, key } = mount();
    addNote();
    key('a');
    key('Escape');
    key('z', { ctrlKey: true, repeat: true });
    expect(sent).toEqual([]);
    key('j', { ctrlKey: true });
    expect(sent).toEqual([1]);
    addNote();
    key('j', { metaKey: true });
    expect(sent).toEqual([1, 2]);
  });

  test('waits on during a drag, which has the document half-way', () => {
    const { editor, sent, addNote, key, mouse, press } = mount();
    const id = addNote() ?? '';
    vi.advanceTimersByTime(250);
    expect(sent).toEqual([1]);
    const x = () => editor.getDocument().elements.find((el) => el.id === id)?.x ?? 0;
    const before = x();
    mouse('pointerdown', before + 20, 20);
    mouse('pointermove', before + 120, 20);
    expect(x()).not.toBe(before);
    key('j', { ctrlKey: true });
    // A second finger, next to the canvas.
    press();
    expect(sent).toEqual([1]);
    mouse('pointerup', before + 120, 20);
    key('j', { ctrlKey: true });
    expect(sent).toEqual([1, 1]);
  });

  test('waits on at a character typed with AltGr or Option, and at Ctrl or Alt alone', () => {
    const { sent, addNote, key } = mount();
    addNote();
    key('Control', { ctrlKey: true });
    key('Alt', { altKey: true });
    // AltGr can come as Ctrl + Alt (Windows); Option on a Mac is Alt.
    key('@', { ctrlKey: true, altKey: true });
    key('ø', { altKey: true });
    key('Dead', { altKey: true });
    key('k', { ctrlKey: true, isComposing: true });
    expect(sent).toEqual([]);
    // The browser's Back, and a letter that Alt does not change.
    key('ArrowLeft', { altKey: true });
    expect(sent).toEqual([1]);
    addNote();
    key('j', { altKey: true });
    expect(sent).toEqual([1, 2]);
  });

  test('is sent as focus moves out, with what the end of the text edit changed', async () => {
    const { editor, root, sent, focusMoves } = mount();
    editor.editText(editor.addBlock('text', { x: 0, y: 0 }) ?? '');
    vi.advanceTimersByTime(250);
    expect(sent).toEqual([1]);
    // Left empty, the text box goes as it loses focus.
    richSurface(root)?.dispatch({ type: 'blur', relatedTarget: null });
    expect(sent).toEqual([1]);
    await focusMoves(null);
    expect(sent).toEqual([1, 0]);
  });

  test('waits on when a press on the editor takes the focus away', async () => {
    const { sent, svg, root, addNote, press, key, focusMoves } = mount();
    addNote();
    // Safari gives a pressed button no focus. Sent now, the change could redraw the button's panel
    // before the click.
    press(svg, root);
    await focusMoves(null);
    expect(sent).toEqual([]);
    key('a');
    await focusMoves(null);
    expect(sent).toEqual([1]);
  });

  test('waits on while focus moves within the editor', async () => {
    const { sent, svg, addNote, focusMoves } = mount();
    addNote();
    await focusMoves(svg);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(250);
    expect(sent).toEqual([1]);
  });
});

test('nothing listens to the page after destroy', () => {
  const { editor, root, win } = mount();
  editor.destroy();
  for (const type of ['pointerdown', 'keydown']) {
    expect(win.listeners.get(type)?.size ?? 0).toBe(0);
  }
  expect(root.listeners.get('focusout')?.size ?? 0).toBe(0);
});
