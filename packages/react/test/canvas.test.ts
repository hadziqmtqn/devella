// @vitest-environment jsdom
// <DevellaCanvas> with the real <devella-canvas> in jsdom (React Testing Library). jsdom has no
// Canvas 2D, so text is measured by estimate; nothing here depends on it.
import {
  type AssetStore,
  createEmptyDocument,
  type Editor,
  type EditorChangeEvent,
} from '@devella/core';
import type { DevellaCanvas as CanvasElement } from '@devella/web';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { createElement, createRef, Fragment, type Ref, StrictMode, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DevellaCanvas, type DevellaCanvasProps } from '../src/index';

afterEach(cleanup);

// A document as a host would keep it: plain JSON, with no pages.
const saved = JSON.parse(JSON.stringify({ ...createEmptyDocument('Saved notes'), sheets: [] }));

function mount(props: DevellaCanvasProps = {}) {
  const ref = createRef<Editor | null>();
  const view = render(createElement(DevellaCanvas, { ...props, ref }));
  const element = () => view.container.querySelector('devella-canvas') as CanvasElement | null;
  const rerender = (next: DevellaCanvasProps) =>
    view.rerender(createElement(DevellaCanvas, { ...next, ref }));
  return { ...view, ref, element, rerender };
}

/** A host that keeps the document in state, and stays while the canvas goes and comes back. */
function Notes({ open, editor }: { open: boolean; editor: Ref<Editor | null> }) {
  const [document, setDocument] = useState<unknown>(saved);
  const onChange = (event: EditorChangeEvent) => setDocument(event.document);
  return open ? createElement(DevellaCanvas, { document, onChange, ref: editor }) : null;
}

/**
 * A host with one state for whichever note is open: `stored` has them all, and a click opens B, at
 * once or when it is `loaded`.
 */
function TwoNotes({
  stored,
  editor,
  loaded,
}: {
  stored: Record<string, unknown>;
  editor: Ref<Editor | null>;
  loaded?: Promise<void>;
}) {
  const [id, setId] = useState('A');
  const [document, setDocument] = useState(stored.A);
  const onChange = (event: EditorChangeEvent) => {
    setDocument(event.document);
    stored[id] = event.document;
  };
  const openB = async () => {
    if (loaded) await loaded;
    setId('B');
    setDocument(stored.B);
  };
  return createElement(
    Fragment,
    null,
    createElement('button', { type: 'button', onClick: openB }, 'Open B'),
    createElement(DevellaCanvas, { key: id, document, onChange, ref: editor }),
  );
}

/** Types `text` into a new sticky note of `editor`, leaving the edit open. */
function typeNote(editor: Editor | null, text: string) {
  act(() => {
    const id = editor?.addBlock('note', { x: 100, y: 100 });
    if (id) editor?.editText(id);
    const canvas = document.querySelector('devella-canvas');
    const note = canvas?.shadowRoot?.querySelector('[data-devella-rich]');
    if (!note) throw new Error('No note is being typed in');
    // What the browser leaves behind; jsdom does not type.
    note.textContent = text;
    note.dispatchEvent(new InputEvent('input', { inputType: 'insertText' }));
  });
}

describe('<DevellaCanvas>', () => {
  test('mounts <devella-canvas> in its div, with the document set before it joins', () => {
    const onReady = vi.fn();
    const { container, element, ref } = mount({
      document: saved,
      className: 'notes',
      style: { height: 400 },
      onReady,
    });
    const div = container.firstElementChild as HTMLDivElement;
    expect(div.className).toBe('notes');
    expect(div.style.height).toBe('400px');
    expect(element()?.parentElement).toBe(div);
    const editor = ref.current;
    expect(editor).toBe(element()?.editor);
    expect(editor?.getDocument().title).toBe('Saved notes');
    // Shown from the start, not loaded after an empty one: nothing to undo.
    expect(editor?.canUndo()).toBe(false);
    expect(onReady).toHaveBeenCalledExactlyOnceWith(editor);
  });

  test('a new document loads; the one onChange sent coming back loads nothing', async () => {
    let last: EditorChangeEvent | undefined;
    const onChange = vi.fn((event: EditorChangeEvent) => {
      last = event;
    });
    const { ref, rerender } = mount({ document: saved, onChange });
    act(() => {
      ref.current?.addSheet();
    });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(last?.document.sheets).toHaveLength(1);

    // Kept in state and passed back: the edit stays undoable.
    rerender({ document: last?.document, onChange });
    expect(ref.current?.canUndo()).toBe(true);
    expect(ref.current?.getDocument().sheets).toHaveLength(1);

    rerender({ document: { ...saved, title: 'Other notes' }, onChange });
    expect(ref.current?.getDocument().title).toBe('Other notes');
    expect(ref.current?.canUndo()).toBe(false);
  });

  test('theme and autosave become attributes and follow the props', () => {
    const { element, rerender } = mount({ theme: 'dark', autosave: 'notes' });
    expect(element()?.getAttribute('theme')).toBe('dark');
    expect(element()?.getAttribute('autosave')).toBe('notes');
    rerender({ theme: 'light' });
    expect(element()?.getAttribute('theme')).toBe('light');
    expect(element()?.hasAttribute('autosave')).toBe(false);
  });

  test('svgSanitizer and fonts are passed to the element', () => {
    const sanitize = (svg: string) => svg;
    const fonts = [{ name: 'My Hand', url: '/fonts/my-hand.woff2' }];
    const { element } = mount({ svgSanitizer: sanitize, fonts });
    expect(element()?.svgSanitizer).toBe(sanitize);
    expect(element()?.fonts).toBe(fonts);
  });

  test('assets is there before the editor, and follows the prop without a new one', async () => {
    const asked: string[] = [];
    const store = (name: string): AssetStore => ({
      kind: 'proxy',
      put: async (_, { hash }) => hash,
      get: async (ref) => {
        asked.push(`${name} ${ref}`);
        return null;
      },
    });
    const asset = (id: string) => ({
      ...{ id, kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1, name: '' },
      ...{ store: 'proxy', ref: `ws/${id}` },
    });
    const withAsset = (id: string) => ({ ...saved, id: `doc_${id}`, assets: { [id]: asset(id) } });
    const first = store('first');
    const second = store('second');
    const { element, ref, rerender } = mount({ assets: first, document: withAsset('a') });
    const editor = ref.current;
    expect(element()?.assets).toBe(first);
    await editor?.getAssetFile('a');
    // A new document and its store in one render: its pictures come from the new store.
    rerender({ assets: second, document: withAsset('b') });
    expect(element()?.assets).toBe(second);
    await ref.current?.getAssetFile('b');
    expect(asked).toEqual(['first ws/a', 'second ws/b']);
    rerender({});
    expect(element()?.assets).toBeUndefined();
    expect(ref.current).toBe(editor);
  });

  test('assets that change together with toolbar: the new editor asks the new store', async () => {
    const asked: string[] = [];
    const store = (name: string): AssetStore => ({
      kind: 'proxy',
      put: async (_, { hash }) => hash,
      get: async (ref) => {
        asked.push(`${name} ${ref}`);
        throw new Error('401');
      },
    });
    const withPicture = {
      ...saved,
      elements: [
        {
          ...{ id: 'p', type: 'image', parentId: null, assetId: 'a', rotation: 0, z: 0 },
          ...{ x: 0, y: 0, width: 40, height: 30, locked: false },
        },
      ],
      assets: {
        a: {
          ...{ id: 'a', kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1 },
          ...{ name: '', store: 'proxy', ref: 'ws/a' },
        },
      },
    };
    const { ref, rerender } = mount({ assets: store('signed out'), document: withPicture });
    await waitFor(() => expect(asked).toEqual(['signed out ws/a']));
    const first = ref.current;
    rerender({ assets: store('signed in'), document: withPicture, toolbar: false });
    expect(ref.current).not.toBe(first);
    await waitFor(() => expect(asked).toEqual(['signed out ws/a', 'signed in ws/a']));
  });

  test('fileSaver is passed to the element and follows the prop, without a new editor', () => {
    const first = () => {};
    const second = () => {};
    const { element, ref, rerender } = mount({ fileSaver: first });
    const editor = ref.current;
    expect(element()?.fileSaver).toBe(first);
    rerender({ fileSaver: second });
    expect(element()?.fileSaver).toBe(second);
    rerender({});
    expect(element()?.fileSaver).toBeUndefined();
    expect(ref.current).toBe(editor);
  });

  test('ui.insets apply without rebuilding the editor', () => {
    const { ref, rerender } = mount({ document: saved });
    const first = ref.current;
    rerender({ document: saved, ui: { insets: { bottom: 56 } } });
    expect(ref.current).toBe(first);
    expect(first?.getUiInsets()).toMatchObject({ bottom: 56, safeArea: true });
    rerender({ document: saved, ui: { insets: { bottom: 40, safeArea: false } } });
    expect(first?.getUiInsets()).toMatchObject({ bottom: 40, safeArea: false });
    rerender({ document: saved });
    expect(ref.current).toBe(first);
    expect(first?.getUiInsets().bottom).toBe(0);
  });

  test('toolbar false hides the built-in UI; changing it rebuilds the editor, keeping the document', () => {
    const onReady = vi.fn();
    const onChange = vi.fn();
    const { element, ref, rerender } = mount({ document: saved, onReady, onChange });
    const ui = () => element()?.shadowRoot?.querySelector('.devella-toolbar');
    expect(ui()).toBeTruthy();
    const first = ref.current;
    act(() => {
      first?.addSheet();
    });

    rerender({ document: saved, onReady, onChange, toolbar: false });
    expect(element()?.toolbar).toBe(false);
    expect(ui()).toBeFalsy();
    expect(ref.current).not.toBe(first);
    expect(ref.current?.getDocument().sheets).toHaveLength(1);
    expect(onReady).toHaveBeenCalledTimes(2);
    // The edit was still waiting to be sent.
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].document.sheets).toHaveLength(1);

    // The same options again (a new but equal `ui` object) rebuild nothing.
    rerender({ document: saved, onReady, onChange, toolbar: false, ui: undefined });
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  test("the editor's selection and tool events reach the callbacks", () => {
    const onSelectionChange = vi.fn();
    const onToolChange = vi.fn();
    const { ref } = mount({ onSelectionChange, onToolChange });
    act(() => {
      ref.current?.setTool('pen');
    });
    expect(onToolChange).toHaveBeenCalledWith({ tool: 'pen' });
    act(() => {
      const id = ref.current?.addBlock('todo', { x: 100, y: 100 });
      ref.current?.setSelection([]);
      if (id) ref.current?.setSelection([id]);
    });
    expect(onSelectionChange).toHaveBeenCalled();
  });

  test('the latest callback is called, without re-subscribing', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { ref, rerender } = mount({ onToolChange: first });
    rerender({ onToolChange: second });
    act(() => {
      ref.current?.setTool('lasso');
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ tool: 'lasso' });
  });

  test('in StrictMode (effects run twice) one element and one working editor remain', () => {
    const ref = createRef<Editor | null>();
    const onChange = vi.fn();
    const canvas = createElement(DevellaCanvas, { document: saved, onChange, ref });
    const { container } = render(createElement(StrictMode, null, canvas));
    const elements = container.querySelectorAll('devella-canvas');
    expect(elements).toHaveLength(1);
    expect(ref.current).toBe((elements[0] as CanvasElement).editor);
    expect(ref.current?.getDocument().title).toBe('Saved notes');
    // Taking the first one away again is not a change.
    expect(onChange).not.toHaveBeenCalled();
  });

  test('unmounting takes the element and its editor away', () => {
    const onChange = vi.fn();
    const { element, ref, unmount, container } = mount({ onChange });
    const el = element();
    expect(el?.editor).toBeTruthy();
    unmount();
    expect(container.querySelector('devella-canvas')).toBeNull();
    expect(el?.editor).toBeNull();
    expect(ref.current).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('what is typed right before a click that unmounts it is sent to onChange, once', () => {
    const onChange = vi.fn();
    const { ref, unmount } = mount({ document: saved, onChange });
    typeNote(ref.current, 'hello world');
    // It waits for the burst of edits to end.
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    unmount();
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].document.elements).toMatchObject([{ text: 'hello world' }]);
  });

  test('nothing is sent once the host unmounts it; until then the ref has the last edit', async () => {
    const onChange = vi.fn();
    const { ref, unmount } = mount({ document: saved, onChange });
    typeNote(ref.current, 'hello world');
    expect(ref.current?.getDocument().elements).toMatchObject([{ text: 'hello world' }]);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a host that keeps the document in state shows the last edit when it mounts again', () => {
    const ref = createRef<Editor | null>();
    const { rerender } = render(createElement(Notes, { open: true, editor: ref }));
    typeNote(ref.current, 'hello world');
    fireEvent.pointerDown(document.body);
    rerender(createElement(Notes, { open: false, editor: ref }));
    expect(ref.current).toBeNull();
    rerender(createElement(Notes, { open: true, editor: ref }));
    expect(ref.current?.getDocument().elements).toMatchObject([{ text: 'hello world' }]);
  });

  test('what is typed right before a click on another note stays in its own note', () => {
    const editor = createRef<Editor | null>();
    const stored: Record<string, unknown> = { A: saved, B: { ...saved, title: 'B' } };
    const view = render(createElement(TwoNotes, { stored, editor }));
    typeNote(editor.current, 'hello world');
    const button = view.getByText('Open B');
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(stored.A).toMatchObject({ title: 'Saved notes', elements: [{ text: 'hello world' }] });
    expect(editor.current?.getDocument()).toMatchObject({ title: 'B', elements: [] });
  });

  test.each([
    ['typing', (editor: Editor | null) => typeNote(editor, 'and more')],
    ['a pan', (editor: Editor | null) => act(() => editor?.setViewport({ x: 40, y: 20, zoom: 1 }))],
  ])(
    '%s that goes on in a note while the next one loads never ends up in the next',
    async (_, goOn) => {
      const editor = createRef<Editor | null>();
      const stored: Record<string, unknown> = { A: saved, B: { ...saved, title: 'B' } };
      let show = () => {};
      const loaded = new Promise<void>((resolve) => {
        show = resolve;
      });
      const view = render(createElement(TwoNotes, { stored, editor, loaded }));
      const button = view.getByText('Open B');
      fireEvent.pointerDown(button);
      fireEvent.click(button);
      goOn(editor.current);
      // The host shows B with that edit still waiting: no press or key comes before it.
      await act(async () => show());
      expect(editor.current?.getDocument()).toMatchObject({ title: 'B', elements: [] });
      // Nor is B saved with A's content once the 250 ms are over.
      await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
      expect(stored.B).toMatchObject({ title: 'B', elements: [] });
    },
  );
});
