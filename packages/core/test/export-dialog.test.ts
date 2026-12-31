// The export dialog's preview (#311): it is the export's SVG, shown as it is. Making a picture of
// it would keep the export itself waiting on a slow phone, so only Export may do that.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  type EditorOptions,
  type ExportOptions,
} from '../src';
import { FakeDocument, type FakeElement, FakeEventTarget } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const PAGE = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template: 'lined', spacing: 32, lineColor: '#d8d4e8' },
  order: 0,
} as const;

type Part = FakeElement & { hidden: boolean; className: string; src?: string };

/** The dialog, open on a 400 × 300 page, in a page that keeps the files behind its blob URLs. */
function openDialog(options: EditorOptions = {}) {
  const doc = new FakeDocument();
  const files = new Map<string, Blob>();
  let urls = 0;
  doc.defaultView = Object.assign(new FakeEventTarget(), {
    document: doc,
    URL: {
      createObjectURL: (file: Blob) => {
        urls += 1;
        files.set(`blob:${urls}`, file);
        return `blob:${urls}`;
      },
      revokeObjectURL: (href: string) => void files.delete(href),
    },
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
  });
  Object.assign(doc, { body: doc.createElement('body') });
  const root = doc.createElement('div');
  const editor = createEditor(root as unknown as HTMLElement, {
    document: {
      ...createEmptyDocument('Trip notes'),
      sheets: [PAGE],
      elements: [{ ...rect('a', 40, 40, 100, 50), parentId: 'p1' }],
    },
    fileSaver: () => {},
    ...options,
  });
  // Node cannot draw a picture.
  const made = vi.spyOn(editor, 'export').mockResolvedValue(new File(['png'], 'trip-notes.png'));

  const part = (name: string) =>
    root.descendants().find((el) => (el as Part).className === name) as Part;
  // What opening it asks of the browser: where the focus goes.
  Object.assign(root.find('data-row', 'scope')[0] as object, { querySelector: () => null });
  Object.assign(part('devella-export-go'), { focus() {} });
  const press = (name: string) => part(name).dispatch({ type: 'click' });
  press('devella-export-button');
  const image = part('devella-export-preview').children[0] as Part;
  return {
    editor,
    made,
    files,
    image,
    press,
    choose(row: string, value: string) {
      const section = root.find('data-row', row)[0] as FakeElement;
      section.find('data-value', value)[0]?.dispatch({ type: 'click' });
    },
    /** What a host does to open it. */
    ask: (detail: object) => root.dispatch({ type: 'devella-export', detail }),
    cancel: part('devella-export-cancel'),
    isOpen: () => !part('devella-export-backdrop').hidden,
    busy: () => part('devella-export-go').getAttribute('aria-disabled') === 'true',
    status: () => part('devella-export-status').textContent,
    /** The message beside the dialog, which is there without it. */
    toast: () => part('devella-toast').textContent,
    /** The file the preview shows. */
    shown: () => files.get(image.src ?? ''),
  };
}

describe("the export dialog's preview", () => {
  test('shows the SVG of the export, with its watermark', async () => {
    const { shown } = openDialog();
    await vi.waitFor(() => expect(shown()).toBeDefined());
    expect(shown()?.type).toBe('image/svg+xml');
    const svg = (await shown()?.text()) ?? '';
    // The page's longest side is 520 px.
    expect(svg).toMatch(/^<svg [^>]*width="520" height="390"/);
    expect(svg).toContain('data-id="a"');
    expect(svg).toContain('data-layer="watermark"');
  });

  test('changing options makes no picture; Export makes one, with the last choices', async () => {
    const { made, choose, press, isOpen } = openDialog();
    choose('format', 'jpg');
    choose('scale', '3');
    choose('format', 'pdf');
    choose('format', 'png');
    choose('scale', '1');
    press('devella-export-go');
    await vi.waitFor(() => expect(isOpen()).toBe(false));
    expect(made.mock.calls).toEqual([[{ scope: 'page', sheet: 'p1', format: 'png', scale: 1 }]]);
  });

  test('a late preview does not replace a newer one, and closing lets go of the last', async () => {
    const page = openDialog();
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    const ends: ((svgs: string[]) => void)[] = [];
    vi.spyOn(page.editor, 'exportSvg').mockImplementation(
      (_options?: ExportOptions) => new Promise((resolve) => ends.push(resolve)),
    );
    page.choose('format', 'jpg');
    page.choose('format', 'png');
    ends[1]?.(['<svg>newer</svg>']);
    await vi.waitFor(async () => expect(await page.shown()?.text()).toBe('<svg>newer</svg>'));
    ends[0]?.(['<svg>late</svg>']);
    await Promise.resolve();
    await Promise.resolve();
    expect(await page.shown()?.text()).toBe('<svg>newer</svg>');
    expect(page.files.size).toBe(1);

    page.press('devella-export-cancel');
    expect(page.files.size).toBe(0);
  });

  test('is empty when the browser cannot draw the SVG', async () => {
    const { image, files, shown, choose } = openDialog();
    await vi.waitFor(() => expect(shown()).toBeDefined());
    Object.assign(image, { removeAttribute: () => delete image.src });
    image.dispatch({ type: 'error' });
    expect(image.src).toBeUndefined();
    expect(files.size).toBe(0);
    choose('format', 'jpg');
    await vi.waitFor(() => expect(shown()).toBeDefined());
  });

  test('has white behind it for the formats that cannot be see-through', async () => {
    const { image, choose } = openDialog();
    await vi.waitFor(() => expect(image.style.background).toBe(''));
    choose('format', 'jpg');
    await vi.waitFor(() => expect(image.style.background).toBe('#ffffff'));
    choose('format', 'png');
    await vi.waitFor(() => expect(image.style.background).toBe(''));
  });
});

describe('when the document changes while the dialog is open', () => {
  const plain = (doc: unknown): Document => JSON.parse(JSON.stringify(doc));
  /** The words of what `page` shows. */
  const shows = async (page: ReturnType<typeof openDialog>) => (await page.shown()?.text()) ?? '';

  test('another note closes it, and a preview still on its way is not shown', async () => {
    const page = openDialog();
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    page.choose('format', 'jpg');
    page.editor.load(createEmptyDocument('Budget'));
    // The next frame, long before `change`.
    await vi.advanceTimersByTimeAsync(20);
    expect(page.isOpen()).toBe(false);
    expect(page.files.size).toBe(0);
  });

  test('another note closes it also where nothing is drawn, without a look at that note', async () => {
    const page = openDialog({ changeDelay: 0 });
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    const asked = vi.spyOn(page.editor, 'exportSvg');
    page.editor.load(createEmptyDocument('Budget'));
    await vi.advanceTimersByTimeAsync(1);
    expect(page.isOpen()).toBe(false);
    expect(asked).not.toHaveBeenCalled();
  });

  test('what is under way goes on without it, and says so when it fails', async () => {
    const page = openDialog();
    let fail = (_error: Error) => {};
    page.made.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    page.press('devella-export-go');
    page.editor.load(createEmptyDocument('Budget'));
    await vi.advanceTimersByTimeAsync(20);
    expect(page.isOpen()).toBe(false);
    fail(new Error('no picture'));
    await vi.waitFor(() => expect(page.toast()).toBe('Export failed. Try a lower quality.'));
  });

  test('so does a copy', async () => {
    const page = openDialog();
    let end = (_ok: boolean) => {};
    vi.spyOn(page.editor, 'copyImage').mockReturnValueOnce(
      new Promise((resolve) => {
        end = resolve;
      }),
    );
    page.press('devella-export-copy');
    page.editor.load(createEmptyDocument('Budget'));
    await vi.advanceTimersByTimeAsync(20);
    end(false);
    await vi.waitFor(() =>
      expect(page.toast()).toBe("This browser didn't allow copying the image. Use Export instead."),
    );
  });

  test('also when it fails before a frame is drawn', async () => {
    const page = openDialog();
    page.made.mockRejectedValueOnce(new Error('no picture'));
    page.press('devella-export-go');
    page.editor.load(createEmptyDocument('Budget'));
    await vi.advanceTimersByTimeAsync(0);
    expect(page.toast()).toBe('Export failed. Try a lower quality.');
    expect(page.isOpen()).toBe(false);
  });

  test('nothing is drawn or told any more once the editor is gone', async () => {
    const page = openDialog();
    let end = (_ok: boolean) => {};
    vi.spyOn(page.editor, 'copyImage').mockReturnValueOnce(
      new Promise((resolve) => {
        end = resolve;
      }),
    );
    page.press('devella-export-copy');
    page.editor.setTitle('Trip, renamed');
    page.editor.destroy();
    const previews = vi.spyOn(page.editor, 'exportSvg');
    end(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(previews).not.toHaveBeenCalled();
    expect(page.files.size).toBe(0);
  });

  test('it opens for the other note at once, also while the first one is being saved', async () => {
    const page = openDialog();
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    page.made.mockReturnValueOnce(new Promise(() => {}));
    page.press('devella-export-go');
    page.press('devella-export-button'); // busy: this one goes on
    expect(page.busy()).toBe(true);
    page.editor.load({ ...plain(page.editor.getDocument()), id: 'budget', title: 'Budget' });
    expect(page.shown()).toBeDefined();
    page.press('devella-export-button');
    // Not the picture of the note before.
    expect(page.shown()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(300);
    expect([page.isOpen(), page.busy()]).toEqual([true, false]);
  });

  test.each(['go', 'copy', 'format'])(
    '%s, pressed before a frame is drawn: closes it',
    async (what) => {
      const page = openDialog();
      const copied = vi.spyOn(page.editor, 'copyImage');
      page.editor.load(createEmptyDocument('Budget'));
      if (what === 'format') page.choose('format', 'jpg');
      else page.press(`devella-export-${what}`);
      expect(page.isOpen()).toBe(false);
      expect(page.made).not.toHaveBeenCalled();
      expect(copied).not.toHaveBeenCalled();
    },
  );

  test('Export and Copy show first what they would be of, when that is not what it showed', async () => {
    const page = openDialog();
    page.press('devella-export-cancel');
    page.editor.setSelection(['a']);
    page.press('devella-export-button');
    const copied = vi.spyOn(page.editor, 'copyImage').mockResolvedValue(true);
    const newer = plain(page.editor.getDocument());
    page.editor.load({ ...newer, sheets: [{ ...PAGE, id: 'p2' }], elements: [] });
    // Not of the page instead of the selection, before the user has seen that.
    const previews = vi.spyOn(page.editor, 'exportSvg');
    page.press('devella-export-copy');
    expect(copied).not.toHaveBeenCalled();
    expect(previews).toHaveBeenCalledOnce(); // at once, however long `change` waits
    await vi.waitFor(async () => expect(await shows(page)).not.toContain('data-id="a"'));
    page.press('devella-export-copy');
    await vi.waitFor(() => expect(page.status()).toMatch(/^Image copied/));
    page.editor.load({
      ...newer,
      sheets: [{ ...PAGE, id: 'p3' }],
      elements: [{ ...rect('c', 40, 40, 100, 50), parentId: 'p3' }],
    });
    page.press('devella-export-go');
    expect(page.made).not.toHaveBeenCalled();
    await vi.waitFor(async () => expect(await shows(page)).toContain('data-id="c"'));
    page.press('devella-export-go');
    const options = { scope: 'page', format: 'png', scale: 2 };
    expect(copied.mock.calls).toEqual([[{ ...options, sheet: 'p2' }]]);
    expect(page.made.mock.calls).toEqual([[{ ...options, sheet: 'p3' }]]);
  });

  test('nor is there an export when the newer version is empty', async () => {
    const page = openDialog();
    const newer = plain(page.editor.getDocument());
    Object.assign(page.cancel, { focus() {} });
    page.editor.load({ ...newer, sheets: [], elements: [] });
    page.press('devella-export-go');
    expect(page.made).not.toHaveBeenCalled();
    expect(page.isOpen()).toBe(true);
  });

  test('a pan makes no new preview, and an export does not have to share with one', async () => {
    const page = openDialog();
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    const previews = vi.spyOn(page.editor, 'exportSvg');
    page.editor.setViewport({ x: 5, y: 5, zoom: 1 });
    await vi.advanceTimersByTimeAsync(300);
    expect(previews).not.toHaveBeenCalled();

    let fail = (_error: Error) => {};
    page.made.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    page.press('devella-export-go');
    page.editor.setTitle('Trip, renamed');
    await vi.advanceTimersByTimeAsync(300);
    expect(previews).not.toHaveBeenCalled();
    fail(new Error('no picture'));
    await vi.waitFor(() => expect(previews).toHaveBeenCalledOnce());
    expect(page.status()).toBe('Export failed. Try a lower quality.');
  });

  test('nor when Export is pressed right after a change: its preview comes afterwards', async () => {
    const page = openDialog();
    await vi.waitFor(() => expect(page.shown()).toBeDefined());
    const previews = vi.spyOn(page.editor, 'exportSvg');
    let fail = (_error: Error) => {};
    page.made.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    page.editor.setTitle('Trip, renamed');
    page.press('devella-export-go');
    await vi.advanceTimersByTimeAsync(300);
    expect(page.made).toHaveBeenCalledOnce();
    expect(previews).not.toHaveBeenCalled();
    fail(new Error('no picture'));
    await vi.waitFor(() => expect(previews).toHaveBeenCalledOnce());
  });

  test('what it says about a copy goes when a newer version is shown', async () => {
    const page = openDialog();
    vi.spyOn(page.editor, 'copyImage').mockResolvedValueOnce(true);
    page.press('devella-export-copy');
    await vi.waitFor(() => expect(page.status()).toMatch(/^Image copied/));
    page.editor.setViewport({ x: 5, y: 5, zoom: 1 });
    await vi.advanceTimersByTimeAsync(300);
    expect(page.status()).toMatch(/^Image copied/);
    page.editor.setTitle('Trip, renamed');
    await vi.advanceTimersByTimeAsync(300);
    expect(page.status()).toBe('');
  });

  test('a newer version of the note is shown, also when it no longer has the page', async () => {
    const page = openDialog();
    await vi.waitFor(async () => expect(await shows(page)).toContain('data-id="a"'));
    const newer = plain(page.editor.getDocument());
    page.editor.load({
      ...newer,
      sheets: [{ ...PAGE, id: 'p2', width: 200, height: 300 }],
      elements: [{ ...rect('b', 40, 40, 100, 50), parentId: 'p2' }],
    });
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(async () => expect(await shows(page)).toContain('data-id="b"'));
    expect(page.isOpen()).toBe(true);
    page.press('devella-export-go');
    await vi.waitFor(() => expect(page.isOpen()).toBe(false));
    // The page most in view, and it stays that one whatever is in view by the time it is saved.
    expect(page.made.mock.calls).toEqual([
      [{ scope: 'page', sheet: 'p2', format: 'png', scale: 2 }],
    ]);
  });

  test('it does not come back to the page it showed when it was open before', async () => {
    const page = openDialog();
    page.press('devella-export-cancel');
    // With a block selected, the scope that fits says no page.
    page.editor.setSelection(['a']);
    page.press('devella-export-button');
    page.choose('scope', 'page');
    page.press('devella-export-cancel');
    // Another page is the one to take now: the first, as nothing has a size here.
    page.editor.load({
      ...plain(page.editor.getDocument()),
      sheets: [
        { ...PAGE, id: 'p2', x: 500 },
        { ...PAGE, order: 1 },
      ],
    });
    page.editor.setSelection(['a']);
    page.ask({ scope: 'page' });
    page.press('devella-export-go');
    expect(page.made.mock.calls).toEqual([
      [{ scope: 'page', sheet: 'p2', format: 'png', scale: 2 }],
    ]);
  });
});
