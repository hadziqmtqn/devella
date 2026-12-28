import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, DocumentError, type EditorChangeEvent } from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { example, v1Doc } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const svgOf = (root: FakeElement) => root.children[0] as FakeElement;
/** What the editor put in its container: the marker attribute of each part, or its class. */
const partsOf = (root: FakeElement) =>
  root.children.map(
    (el) =>
      el.getAttributeNames().find((name) => name.startsWith('data-devella-')) ??
      (el as unknown as { className?: string }).className ??
      el.tagName,
  );
const drawnIds = (root: FakeElement) =>
  svgOf(root)
    .find('data-id')
    .map((el) => el.getAttribute('data-id'));

describe('createEditor', () => {
  test('mounts a labelled SVG, the watermark and the UI, and removes them on destroy', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container);
    expect(partsOf(root).slice(1)).toEqual([
      'data-devella-watermark',
      'data-devella-insets',
      'devella-ui',
    ]);
    expect(svgOf(root).tagName).toBe('svg');
    expect(svgOf(root).getAttribute('aria-label')).toBe('Notes canvas');
    editor.destroy();
    expect(root.children).toHaveLength(0);
  });

  test('takes UI text from locale and messages, falling back to English', () => {
    const translated = fakeContainer();
    createEditor(translated.container, {
      locale: 'id',
      messages: { 'canvas.label': 'Kanvas', 'document.untitled': 'Tanpa judul' },
    });
    expect(svgOf(translated.root).getAttribute('aria-label')).toBe('Kanvas');

    const untranslated = fakeContainer();
    const editor = createEditor(untranslated.container, { locale: 'id', messages: {} });
    expect(svgOf(untranslated.root).getAttribute('aria-label')).toBe('Notes canvas');
    expect(editor.getDocument().title).toBe('Untitled');
  });

  test('without a document it starts an empty one', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container);
    const doc = editor.getDocument();
    expect(doc).toMatchObject({ schemaVersion: 2, title: 'Untitled', sheets: [], elements: [] });
    expect(doc.id).toMatch(/^doc_[0-9a-z]{12}$/);
    expect(drawnIds(root)).toEqual([]);
    expect(editor.undo()).toBe(false);
  });

  test('draws the document it is given at once', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    expect(editor.getDocument()).toEqual(example);
    expect(drawnIds(root)).toEqual(['el_1', 'el_2']);
    expect(svgOf(root).find('data-sheet', 'sh_1')).toHaveLength(1);
  });

  test('migrates an old document and refuses a broken one', () => {
    const { container } = fakeContainer();
    expect(createEditor(container, { document: v1Doc([]) }).getDocument().schemaVersion).toBe(2);
    expect(() => createEditor(fakeContainer().container, { document: { nope: 1 } })).toThrow(
      DocumentError,
    );
  });
});

describe('load and the change event', () => {
  test('load redraws on the next frame and keeps a broken document out', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const other = { ...example, id: 'doc_2', elements: [example.elements[0]] };
    editor.load(other);
    expect(editor.getDocument().id).toBe('doc_2');
    expect(drawnIds(root)).toEqual(['el_1', 'el_2']); // not drawn yet
    vi.advanceTimersByTime(16);
    expect(drawnIds(root)).toEqual(['el_1']);

    expect(() => editor.load({ ...example, schemaVersion: 9 })).toThrow(DocumentError);
    expect(editor.getDocument().id).toBe('doc_2');
  });

  test('several changes in a frame are drawn once', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const svg = svgOf(root);
    const world = svg.find('data-layer', 'world')[0] as FakeElement;
    const setAttribute = vi.spyOn(world, 'setAttribute');
    editor.load({ ...example, viewport: { x: 1, y: 0, zoom: 1 } });
    editor.load({ ...example, viewport: { x: 2, y: 0, zoom: 1 } });
    editor.load({ ...example, viewport: { x: 3, y: 0, zoom: 1 } });
    expect(setAttribute).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(setAttribute).toHaveBeenCalledOnce();
    expect(world.getAttribute('transform')).toBe('translate(3 0) scale(1)');
  });

  test('change fires once after a quiet time, with the latest document', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: example, changeDelay: 100 });
    const events: EditorChangeEvent[] = [];
    editor.on('change', (e) => events.push(e));
    editor.load({ ...example, title: 'one' });
    vi.advanceTimersByTime(60);
    editor.load({ ...example, title: 'two' });
    vi.advanceTimersByTime(60);
    expect(events).toHaveLength(0);
    vi.advanceTimersByTime(40);
    expect(events).toHaveLength(1);
    expect(events[0]?.origin).toBe('api');
    expect(events[0]?.document.title).toBe('two');
    expect(events[0]?.document).toBe(editor.getDocument());
  });

  test('destroy sends a change that is still waiting, then stops', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const seen = vi.fn();
    editor.on('change', seen);
    editor.load({ ...example, title: 'last edit' });
    editor.destroy();
    expect(seen).toHaveBeenCalledOnce();
    expect(seen.mock.calls[0]?.[0].document.title).toBe('last edit');
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveBeenCalledOnce();
  });

  test('off() stops a listener', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const seen = vi.fn();
    editor.on('change', seen)();
    editor.load({ ...example, title: 'x' });
    vi.advanceTimersByTime(1000);
    expect(seen).not.toHaveBeenCalled();
  });
});

const zoomText = (root: FakeElement) =>
  (root.find('data-zoom')[0] as (FakeElement & { textContent?: string }) | undefined)?.textContent;

describe('the viewport', () => {
  test('setViewport pans and zooms within 10–400%, is saved, and is not an undo step', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const seen = vi.fn();
    editor.on('change', seen);
    editor.setViewport({ x: 12, y: -4, zoom: 9 });
    expect(editor.getViewport()).toEqual({ x: 12, y: -4, zoom: 4 });
    editor.setViewport({ x: 0, y: 0, zoom: 0 });
    expect(editor.getViewport().zoom).toBe(0.1);
    expect(editor.undo()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveBeenCalledOnce();
    expect(seen.mock.calls[0]?.[0].document.viewport).toEqual({ x: 0, y: 0, zoom: 0.1 });
  });

  test('the viewport event fires once per drawn frame, only when it moved', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    const seen = vi.fn();
    editor.on('viewport', seen);
    editor.setViewport({ x: 1, y: 0, zoom: 1 });
    editor.setViewport({ x: 2, y: 0, zoom: 1.5 });
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(seen).toHaveBeenCalledOnce();
    expect(seen).toHaveBeenCalledWith({ x: 2, y: 0, zoom: 1.5 });
    const world = svgOf(root).find('data-layer', 'world')[0];
    expect(world?.getAttribute('transform')).toBe('translate(2 0) scale(1.5)');

    editor.load({ ...example, title: 'same view', viewport: { x: 2, y: 0, zoom: 1.5 } });
    vi.advanceTimersByTime(16);
    expect(seen).toHaveBeenCalledOnce();
  });

  test('the zoom label shows the zoom as a percentage', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: example });
    expect(zoomText(root)).toBe('100%');
    expect(root.find('aria-label', 'Zoom')).toHaveLength(1);
    editor.setViewport({ x: 0, y: 0, zoom: 0.333 });
    vi.advanceTimersByTime(16);
    expect(zoomText(root)).toBe('33%');
  });

  test('the zoom label is translated, and can be hidden alone or with all UI', () => {
    const translated = fakeContainer();
    createEditor(translated.container, {
      locale: 'fr',
      messages: { 'zoom.percent': '{percent} %', 'zoom.label': 'Zoom (fr)' },
    });
    expect(zoomText(translated.root)).toBe('100 %');

    const noZoom = fakeContainer();
    createEditor(noZoom.container, { ui: { zoom: false } });
    expect(noZoom.root.find('data-zoom')).toHaveLength(0);
    expect(partsOf(noZoom.root)).toContain('devella-ui');

    const bare = fakeContainer();
    createEditor(bare.container, { toolbar: false });
    // The watermark is not part of the optional UI: it stays.
    expect(partsOf(bare.root).slice(1)).toEqual(['data-devella-watermark', 'data-devella-insets']);
  });
});
