// The export dialog's preview (#311): it is the export's SVG, shown as it is. Making a picture of
// it would keep the export itself waiting on a slow phone, so only Export may do that.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ExportOptions } from '../src';
import { openDialog } from './export-dialog-helpers';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});
afterEach(() => {
  vi.useRealTimers();
});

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
