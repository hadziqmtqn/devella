// The export dialog's preview (#311): it is the export's SVG, shown as it is. Making a picture of
// it would keep the export itself waiting on a slow phone, so only Export may do that.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument, type ExportOptions } from '../src';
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
function openDialog() {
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
    isOpen: () => !part('devella-export-backdrop').hidden,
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
