// What an import left out (#319): the `imageproblem` event, and the message the built-in UI makes
// of it.

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  createTranslator,
  type EditorOptions,
  type ImageElement,
  ImageImportError,
  type ImageProblem,
  memoryAssetStore,
} from '../src';
import { ImageProblems } from '../src/image/problems';
import { imageProblemText } from '../src/ui/image-problems';
import { UiState } from '../src/ui/state';
import { mountToast, TOAST_CHAR_MS, TOAST_MS } from '../src/ui/toast';
import { type FakeElement, fakeContainer } from './fake-dom';
import { rect } from './fixtures';
import { fakeProcessor, picture, SVG_ICON, slowProcessor, svgFile } from './image-helpers';

const broken = (name = 'broken.png') => new File(['{}'], name, { type: 'image/png' });
const pdf = (name = 'notes.pdf') => new File(['%PDF'], name, { type: 'application/pdf' });

function mount(options: EditorOptions = {}) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: createEmptyDocument('Pictures'),
    toolbar: false,
    imageProcessor: fakeProcessor(),
    ...options,
  });
  const told: ImageProblem[][] = [];
  editor.on('imageproblem', ({ files }) => told.push(files));
  const canvas = root.descendants().find((el) => el.tagName === 'svg') as FakeElement;
  Object.assign(canvas, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  });
  /** Fires a drop or a paste of `files`; `text` came with them. */
  const hand = (type: 'drop' | 'paste', files: File[], text = '') => {
    const data = { files, types: ['Files'], getData: () => text };
    const event = {
      ...{ type, target: canvas, clientX: 0, clientY: 0, defaultPrevented: false },
      preventDefault() {
        event.defaultPrevented = true;
      },
      ...(type === 'drop' ? { dataTransfer: data } : { clipboardData: data }),
    };
    return (type === 'drop' ? canvas : root).dispatch(event);
  };
  const pictures = () =>
    editor.getDocument().elements.filter((el): el is ImageElement => el.type === 'image');
  return { editor, root, told, hand, pictures };
}

describe('the imageproblem event', () => {
  test('a drop: each file that did not go in, with its reason; the others do go in', async () => {
    const { told, hand, pictures } = mount();
    hand('drop', [picture(40, 20), pdf(), broken(), svgFile()]);
    await vi.waitFor(() => expect(told).toHaveLength(1));
    expect(told[0]).toEqual([
      { name: 'broken.png', problem: 'unreadable' },
      { name: 'icon.svg', problem: 'no-sanitizer' },
      { name: 'notes.pdf', problem: 'format' },
    ]);
    expect(pictures()).toHaveLength(1);
  });

  test('files past the 12 one import takes', async () => {
    const { told, hand, pictures } = mount();
    const files = Array.from({ length: 14 }, (_, i) => picture(20 + i, 20, `${i + 1}.png`));
    hand('drop', files);
    await vi.waitFor(() => expect(told).toHaveLength(1));
    expect(told[0]).toEqual([
      { name: '13.png', problem: 'limit' },
      { name: '14.png', problem: 'limit' },
    ]);
    expect(pictures()).toHaveLength(12);
  });

  test('nothing when every picture went in', async () => {
    const { told, hand, pictures } = mount();
    hand('drop', [picture(40, 20)]);
    hand('paste', [picture(20, 40)]);
    await vi.waitFor(() => expect(pictures()).toHaveLength(2));
    expect(told).toEqual([]);
  });

  test('a pasted file that is no picture is told of, and does not paste blocks copied before', async () => {
    const { editor, told, hand } = mount({
      document: { ...createEmptyDocument('Blocks'), elements: [rect('a', 0, 0, 100, 50)] },
    });
    editor.setSelection(['a']);
    editor.copyElements();
    const event = hand('paste', [pdf()]);
    await vi.waitFor(() => expect(told).toEqual([[{ name: 'notes.pdf', problem: 'format' }]]));
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getDocument().elements).toHaveLength(1);
  });

  test('a paste without files stays with the blocks', () => {
    const { told, hand } = mount();
    expect(hand('paste', [], 'some words').defaultPrevented).toBe(false);
    expect(told).toEqual([]);
  });

  test('replaceImage tells why; the picture stays', async () => {
    const { editor, told, pictures } = mount();
    const { ids } = await editor.insertImages([picture(400, 200)]);
    const id = ids[0] as string;
    const before = pictures()[0];
    expect(await editor.replaceImage(id, broken())).toBe(false);
    expect(await editor.replaceImage(id, pdf())).toBe(false);
    expect(told).toEqual([
      [{ name: 'broken.png', problem: 'unreadable' }],
      [{ name: 'notes.pdf', problem: 'format' }],
    ]);
    expect(pictures()[0]).toBe(before);
    expect(await editor.replaceImage(id, picture(30, 30))).toBe(true);
    // Not a picture to replace: nothing is wrong with the file.
    expect(await editor.replaceImage('nope', picture(31, 31))).toBe(false);
    expect(told).toHaveLength(2);
  });

  test('a processor whose hash is no asset id (#357): the picture is not added', async () => {
    const { editor, told, hand, pictures } = mount({
      imageProcessor: {
        ...fakeProcessor(),
        hash: async (file) => (await fakeProcessor().hash(file)).toUpperCase(),
      },
    });
    const refused = { name: 'pic.png', problem: 'no-processor' };
    hand('drop', [picture(40, 20)]);
    await vi.waitFor(() => expect(told).toEqual([[refused]]));
    const result = await editor.insertImages([picture(40, 20)]);
    expect(result).toEqual({ ids: [], failed: [refused], skipped: 0 });
    expect(pictures()).toHaveLength(0);
    expect(editor.getDocument().assets).toEqual({});
  });

  test('nothing for a replacement that another document made pointless', async () => {
    const processor = slowProcessor();
    const { editor, told } = mount({ imageProcessor: processor });
    const inserting = editor.insertImages([picture(400, 200)]);
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    processor.release();
    const { ids } = await inserting;
    const replacing = editor.replaceImage(ids[0] as string, broken());
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    editor.load(createEmptyDocument('Another'));
    processor.release();
    expect(await replacing).toBe(false);
    expect(told).toEqual([]);
  });

  test('nothing for files left out of an import that another document made pointless', async () => {
    const processor = slowProcessor();
    const { editor, told, hand, pictures } = mount({ imageProcessor: processor });
    hand('drop', [picture(40, 20), pdf()]);
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    editor.load(createEmptyDocument('Another'));
    processor.release();
    // Imports are applied in turn: once this one is in, the drop has had its turn.
    const next = editor.insertImages([picture(30, 30)]);
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    processor.release();
    expect((await next).ids).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve));
    expect(told).toEqual([]);
    expect(pictures()).toHaveLength(1);
  });

  test('nothing for a replacement of a picture that is gone by then', async () => {
    const processor = slowProcessor();
    const { editor, told } = mount({ imageProcessor: processor });
    const inserting = editor.insertImages([picture(400, 200)]);
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    processor.release();
    const id = (await inserting).ids[0] as string;
    const replacing = editor.replaceImage(id, broken());
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(0);
    processor.release();
    expect(await replacing).toBe(false);
    expect(told).toEqual([]);
  });

  test('replaceImage without an image processor: no-processor, for a picture there is', async () => {
    const source = mount();
    await source.editor.insertImages([picture(400, 200)]);
    const document = structuredClone(source.editor.getDocument()) as ReturnType<
      typeof createEmptyDocument
    >;
    const { editor, told, pictures } = mount({ document, imageProcessor: undefined });
    const id = pictures()[0]?.id as string;
    expect(await editor.replaceImage(id, picture(30, 30))).toBe(false);
    expect(await editor.replaceImage(id, pdf())).toBe(false);
    expect(await editor.replaceImage('nope', picture(30, 30))).toBe(false);
    expect(told).toEqual([
      [{ name: 'pic.png', problem: 'no-processor' }],
      [{ name: 'notes.pdf', problem: 'format' }],
    ]);
  });

  test('a listener that throws stops neither the import nor the other listeners', () => {
    const later: (() => void)[] = [];
    vi.stubGlobal('queueMicrotask', (run: () => void) => later.push(run));
    try {
      const problems = new ImageProblems();
      const heard = vi.fn();
      problems.on(() => {
        throw new Error('host');
      });
      problems.on(heard);
      const files: ImageProblem[] = [{ name: 'a.png', problem: 'unreadable' }];
      expect(() => problems.report(files)).not.toThrow();
      expect(heard).toHaveBeenCalledWith({ files });
      // It still surfaces, as an uncaught error of the host's.
      expect(later).toHaveLength(1);
      expect(later[0]).toThrow('host');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('insertImages says it in its result, not here', async () => {
    const { editor, told } = mount();
    const result = await editor.insertImages([broken(), pdf()]);
    expect(result).toEqual({
      ids: [],
      failed: [{ name: 'broken.png', problem: 'unreadable' }],
      skipped: 1,
    });
    expect(told).toEqual([]);
  });

  test('a store that cannot keep the file: not-stored, or the reason it gives itself', async () => {
    const full = { ...memoryAssetStore(), put: () => Promise.reject(new Error('quota')) };
    const { editor } = mount({ assets: full });
    const { failed } = await editor.insertImages([picture(40, 20)]);
    expect(failed).toEqual([{ name: 'pic.png', problem: 'not-stored' }]);

    const picky = {
      ...memoryAssetStore(),
      put: () => Promise.reject(new ImageImportError('format')),
    };
    const other = await mount({ assets: picky }).editor.insertImages([picture(40, 20)]);
    expect(other.failed).toEqual([{ name: 'pic.png', problem: 'format' }]);
  });

  test('an icon from the Library that cannot be imported', async () => {
    const { editor, told } = mount({
      svgSanitizer: () => {
        throw new ImageImportError('svg-unusable');
      },
    });
    editor.registerIconPack({ prefix: 'p', icons: { house: { body: '<path d="M0 0h1"/>' } } });
    expect(await editor.insertIcon('p', 'house')).toBeNull();
    editor.registerIconSource({
      id: 'mine',
      label: 'Mine',
      search: async () => [],
      load: async () => SVG_ICON,
    });
    expect(await editor.insertSourceIcon('mine', { id: '1', name: 'star' })).toBeNull();
    expect(told).toEqual([
      [{ name: 'house.svg', problem: 'svg-unusable' }],
      [{ name: 'star.svg', problem: 'svg-unusable' }],
    ]);
  });
});

describe('the message', () => {
  const t = createTranslator();
  const text = (problem: ImageProblem['problem'], ...names: string[]) =>
    imageProblemText(
      names.map((name) => ({ name, problem })),
      t,
    );

  test('one file: its name and the reason', () => {
    expect(text('unreadable', 'a.png')).toBe('Could not add “a.png”. The file may be damaged.');
    expect(text('format', 'a.heic')).toBe(
      'Could not add “a.heic”. Use PNG, JPEG, WebP, GIF or SVG.',
    );
    expect(text('svg-unusable', 'a.svg')).toBe('Could not add “a.svg”. It has nothing to show.');
    expect(text('no-sanitizer', 'a.svg')).toBe('SVG pictures can’t be added here.');
    expect(text('no-processor', 'a.png')).toBe('Pictures can’t be added on this page.');
    expect(text('not-stored', 'a.png')).toBe(
      'Could not save “a.png”. The storage may be full or out of reach.',
    );
    expect(text('limit', 'a.png')).toBe('1 file left out: 12 pictures can be added at a time.');
  });

  test('several files with the same reason: how many, and the reason', () => {
    expect(text('unreadable', 'a', 'b')).toBe('Could not add 2 files. They may be damaged.');
    expect(text('format', 'a', 'b')).toBe('2 files left out: not PNG, JPEG, WebP, GIF or SVG.');
    expect(text('svg-unusable', 'a', 'b')).toBe(
      'Could not add 2 files. They have nothing to show.',
    );
    expect(text('no-sanitizer', 'a', 'b')).toBe('SVG pictures can’t be added here.');
    expect(text('no-processor', 'a', 'b')).toBe('Pictures can’t be added on this page.');
    expect(text('not-stored', 'a', 'b')).toBe(
      'Could not save 2 files. The storage may be full or out of reach.',
    );
    expect(text('limit', 'a', 'b', 'c')).toBe(
      '3 files left out: 12 pictures can be added at a time.',
    );
  });

  test('several reasons: only how many; no files: nothing', () => {
    const files: ImageProblem[] = [
      { name: 'a.png', problem: 'unreadable' },
      { name: 'b.pdf', problem: 'format' },
      { name: 'c.pdf', problem: 'format' },
    ];
    expect(imageProblemText(files, t)).toBe('Could not add 3 files.');
    expect(imageProblemText([], t)).toBeNull();
  });

  test('a file without a name is counted; a long name loses its middle', () => {
    expect(text('unreadable', '')).toBe('Could not add 1 file. It may be damaged.');
    expect(text('unreadable', 'Screenshot 2026-12-27 at 10.59.09 on the laptop.png')).toBe(
      'Could not add “Screenshot 2026-12-27…laptop.png”. The file may be damaged.',
    );
  });
});

describe('on screen', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const pill = (root: FakeElement) =>
    root
      .descendants()
      .find((el) => (el as unknown as { className?: string }).className === 'devella-toast');

  test('the built-in UI shows it, whatever parts are on; with the UI off nothing shows', async () => {
    const off = Object.fromEntries(
      [
        ...['tools', 'history', 'zoom', 'reading', 'contextMenu', 'pages', 'brand', 'more'],
        ...['find', 'bubble', 'formatBubble', 'library', 'strip', 'settings', 'export'],
      ].map((part) => [part, false]),
    );
    const shown = mount({ toolbar: true, ui: off });
    shown.hand('drop', [pdf()]);
    await vi.waitFor(() =>
      expect(pill(shown.root)?.textContent).toBe(
        'Could not add “notes.pdf”. Use PNG, JPEG, WebP, GIF or SVG.',
      ),
    );

    const hidden = mount();
    hidden.hand('drop', [pdf()]);
    await vi.waitFor(() => expect(hidden.told).toHaveLength(1));
    expect(pill(hidden.root)).toBeUndefined();
  });

  test('a message stays as long as it takes to read', () => {
    vi.useFakeTimers();
    const { container, root } = fakeContainer();
    const state = new UiState(container);
    const stop = mountToast(container, state);
    state.notify('Saved');
    vi.advanceTimersByTime(TOAST_MS);
    expect(pill(root)?.textContent).toBe('');
    const long = 'x'.repeat(60);
    state.notify(long);
    vi.advanceTimersByTime(60 * TOAST_CHAR_MS - 1);
    expect(pill(root)?.textContent).toBe(long);
    vi.advanceTimersByTime(1);
    expect(pill(root)?.textContent).toBe('');
    stop();
  });
});
