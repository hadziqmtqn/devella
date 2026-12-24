// The `fileSaver` editor option (#298): the host takes the files the built-in UI makes, from the
// export dialog and from Save as .devella file, and the UI waits for it before it says that the
// file is saved. Without the option the browser downloads them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  createTranslator,
  type EditorOptions,
  type FileSaver,
} from '../src';
import { archiveActions } from '../src/ui/archive';
import { uiFileSaver } from '../src/ui/file-saver';
import { FakeDocument, type FakeElement, FakeEventTarget } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});
afterEach(() => {
  vi.useRealTimers();
});

/** An editor in a page that notes the downloads: links clicked from script, and their files. */
function mount(options: EditorOptions = {}) {
  const doc = new FakeDocument();
  const files = new Map<string, Blob>();
  const downloads: { name: string; file: Blob | undefined }[] = [];
  const createElement = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const el = createElement(tag);
    if (tag !== 'a') return el;
    const click = () => {
      const { href, download } = el as unknown as HTMLAnchorElement;
      downloads.push({ name: download, file: files.get(href) });
    };
    return Object.assign(el, { click });
  };
  const url = {
    createObjectURL: (file: Blob) => {
      const href = `blob:${files.size}`;
      files.set(href, file);
      return href;
    },
    revokeObjectURL: (href: string) => void files.delete(href),
  };
  doc.defaultView = Object.assign(new FakeEventTarget(), {
    URL: url,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
  });
  Object.assign(doc, { body: createElement('body') });
  const root = createElement('div');
  const container = root as unknown as HTMLElement;
  const document = {
    ...createEmptyDocument('Trip notes'),
    elements: [rect('a', 0, 0, 100, 50)],
  };
  const editor = createEditor(container, { document, ...options });
  return { editor, container, root, downloads, files };
}

/** A host that notes the files it gets, and ends each save when the test says so. */
function slowHost() {
  const files: File[] = [];
  let end: { resolve(): void; reject(error: Error): void } | undefined;
  const fileSaver: FileSaver = (file) =>
    new Promise((resolve, reject) => {
      files.push(file);
      end = { resolve, reject };
    });
  return {
    files,
    fileSaver,
    saved: () => end?.resolve(),
    failed: () => end?.reject(new Error('disk full')),
  };
}

// A host fails with a rejected promise, or by throwing before it has one.
const failing: [string, FileSaver][] = [
  ['rejects', () => Promise.reject(new Error('disk full'))],
  [
    'throws',
    () => {
      throw new Error('no such folder');
    },
  ],
];

describe('the export dialog', () => {
  const PICTURE = new File(['png'], 'trip-notes.png', { type: 'image/png' });

  /** Opens the dialog of an editor that makes PICTURE (Node cannot draw one). */
  function openDialog(options?: EditorOptions) {
    const page = mount(options);
    vi.spyOn(page.editor, 'export').mockResolvedValue(PICTURE);
    type Part = FakeElement & { hidden: boolean; className: string };
    const part = (name: string) =>
      page.root.descendants().find((el) => (el as Part).className === name) as Part;
    // What opening it asks of the browser: where the focus goes.
    Object.assign(page.root.find('data-row', 'scope')[0] as object, { querySelector: () => null });
    Object.assign(part('devella-export-go'), { focus() {} });
    const press = (name: string) => part(name).dispatch({ type: 'click' });
    press('devella-export-button');
    return {
      ...page,
      press,
      isOpen: () => !part('devella-export-backdrop').hidden,
      go: () => part('devella-export-go'),
      status: () => part('devella-export-status').textContent,
    };
  }

  test('hands the file to the host, and closes once it is saved', async () => {
    const host = slowHost();
    const { press, isOpen, go, status, downloads } = openDialog({ fileSaver: host.fileSaver });
    press('devella-export-go');
    await vi.waitFor(() => expect(host.files).toEqual([PICTURE]));
    expect(isOpen()).toBe(true);
    expect(go().textContent).toBe('Preparing…');
    expect(go().getAttribute('aria-disabled')).toBe('true');
    // One save at a time.
    press('devella-export-go');
    host.saved();
    await vi.waitFor(() => expect(isOpen()).toBe(false));
    expect(host.files).toHaveLength(1);
    expect(go().textContent).toBe('Export');
    expect(go().getAttribute('aria-disabled')).toBe('false');
    expect(status()).toBe('');
    expect(downloads).toEqual([]);
  });

  test.each(failing)('stays open and says so when the host %s', async (_how, fail) => {
    const fileSaver = vi.fn(fail);
    const { press, isOpen, status, downloads } = openDialog({ fileSaver });
    press('devella-export-go');
    await vi.waitFor(() => expect(status()).toBe('Export failed. Try a lower quality.'));
    expect(isOpen()).toBe(true);
    expect(downloads).toEqual([]);

    // It can be tried again.
    fileSaver.mockImplementation(() => {});
    press('devella-export-go');
    await vi.waitFor(() => expect(isOpen()).toBe(false));
    expect(fileSaver).toHaveBeenCalledTimes(2);
    expect(status()).toBe('');
  });

  test('opened again while the host is still saving, it stays open', async () => {
    const host = slowHost();
    const { press, isOpen, go } = openDialog({ fileSaver: host.fileSaver });
    press('devella-export-go');
    await vi.waitFor(() => expect(host.files).toHaveLength(1));
    press('devella-export-cancel');
    expect(isOpen()).toBe(false);
    press('devella-export-button');
    expect(go().textContent).toBe('Preparing…');
    host.saved();
    await vi.waitFor(() => expect(go().textContent).toBe('Export'));
    expect(isOpen()).toBe(true);
  });

  test('without a host the browser downloads the file', async () => {
    const { press, isOpen, downloads } = openDialog();
    press('devella-export-go');
    await vi.waitFor(() => expect(isOpen()).toBe(false));
    expect(downloads).toEqual([{ name: 'trip-notes.png', file: PICTURE }]);
  });
});

describe('Save as .devella file', () => {
  /** The menu's action, saving through `fileSaver` as the UI does, and the messages it shows. */
  function archive(fileSaver?: FileSaver) {
    const { editor, container, downloads } = mount({ toolbar: false });
    const messages: string[] = [];
    const actions = archiveActions(
      container,
      container,
      editor,
      createTranslator(),
      (text) => messages.push(text),
      uiFileSaver(container, fileSaver),
    );
    return { save: () => actions.save(), messages, downloads };
  }

  test('hands the file to the host, and says that it is saved once it is', async () => {
    const host = slowHost();
    const { save, messages, downloads } = archive(host.fileSaver);
    save();
    await vi.waitFor(() => expect(host.files).toHaveLength(1));
    const [file] = host.files;
    expect(file).toMatchObject({ name: 'trip-notes.devella', type: 'application/zip' });
    expect(file?.size).toBeGreaterThan(0);
    expect(messages).toEqual([]);
    host.saved();
    await vi.waitFor(() => expect(messages).toEqual(['trip-notes.devella saved']));
    expect(downloads).toEqual([]);
  });

  test.each(failing)('says so when the host %s', async (_how, fail) => {
    const { save, messages, downloads } = archive(fail);
    save();
    await vi.waitFor(() => expect(messages).toEqual(['Could not save the .devella file']));
    expect(downloads).toEqual([]);
  });

  test('without a host the browser downloads the file', async () => {
    const { save, messages, downloads } = archive();
    save();
    await vi.waitFor(() => expect(messages).toEqual(['trip-notes.devella saved']));
    expect(downloads).toMatchObject([{ name: 'trip-notes.devella' }]);
    expect(downloads[0]?.file?.type).toBe('application/zip');
  });
});
