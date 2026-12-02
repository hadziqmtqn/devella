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
const drawnIds = (root: FakeElement) =>
  svgOf(root)
    .find('data-id')
    .map((el) => el.getAttribute('data-id'));

describe('createEditor', () => {
  test('mounts a labelled SVG and the watermark, and removes both on destroy', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container);
    expect(root.children.map((el) => el.tagName)).toEqual(['svg', 'div']);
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
