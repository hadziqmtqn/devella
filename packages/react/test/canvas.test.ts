// @vitest-environment jsdom
// <DevellaCanvas> with the real <devella-canvas> in jsdom (React Testing Library). jsdom has no
// Canvas 2D, so text is measured by estimate; nothing here depends on it.
import { createEmptyDocument, type Editor, type EditorChangeEvent } from '@devella/core';
import type { DevellaCanvas as CanvasElement } from '@devella/web';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createElement, createRef, StrictMode } from 'react';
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
    const { element, ref, rerender } = mount({ document: saved, onReady });
    const ui = () => element()?.shadowRoot?.querySelector('.devella-toolbar');
    expect(ui()).toBeTruthy();
    const first = ref.current;
    act(() => {
      first?.addSheet();
    });

    rerender({ document: saved, onReady, toolbar: false });
    expect(element()?.toolbar).toBe(false);
    expect(ui()).toBeFalsy();
    expect(ref.current).not.toBe(first);
    expect(ref.current?.getDocument().sheets).toHaveLength(1);
    expect(onReady).toHaveBeenCalledTimes(2);

    // The same options again (a new but equal `ui` object) rebuild nothing.
    rerender({ document: saved, onReady, toolbar: false, ui: undefined });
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
    const { container } = render(
      createElement(StrictMode, null, createElement(DevellaCanvas, { document: saved, ref })),
    );
    const elements = container.querySelectorAll('devella-canvas');
    expect(elements).toHaveLength(1);
    expect(ref.current).toBe((elements[0] as CanvasElement).editor);
    expect(ref.current?.getDocument().title).toBe('Saved notes');
  });

  test('unmounting takes the element and its editor away', () => {
    const { element, ref, unmount, container } = mount();
    const el = element();
    expect(el?.editor).toBeTruthy();
    unmount();
    expect(container.querySelector('devella-canvas')).toBeNull();
    expect(el?.editor).toBeNull();
    expect(ref.current).toBeNull();
  });
});
