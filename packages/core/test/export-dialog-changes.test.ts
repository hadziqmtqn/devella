// The document changes while the export dialog is open: another one is loaded, or a newer version of
// the same one. The file is always of what the dialog shows (#356).

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEmptyDocument } from '../src';
import { openDialog, PAGE, plain, shows } from './export-dialog-helpers';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('when the document changes while the dialog is open', () => {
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

  test.each([[['late']], [[]]])(
    'the blocks selected when it opened are exported, not %j',
    async (then) => {
      const page = openDialog();
      page.press('devella-export-cancel');
      page.editor.setSelection(['a']);
      page.press('devella-export-button');
      await vi.waitFor(async () => expect(await shows(page)).toContain('data-id="a"'));
      // An import that lands now selects the new picture; a host may select nothing.
      const newer = plain(page.editor.getDocument());
      const elements = [...newer.elements, { ...rect('late', 200, 40, 50, 50), parentId: 'p1' }];
      page.editor.load({ ...newer, elements });
      page.editor.setSelection(then);
      page.press('devella-export-go');
      expect(page.made.mock.calls).toEqual([
        [{ scope: 'selection', ids: ['a'], format: 'png', scale: 2, background: 'transparent' }],
      ]);
    },
  );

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
