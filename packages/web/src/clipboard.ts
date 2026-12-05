import type { EditorClipboard } from '@devella/core';

/** How long a menu Paste waits for the browser to hand over the clipboard, ms. */
export const CLIPBOARD_READ_TIMEOUT = 1000;

/**
 * The browser's clipboard (`navigator.clipboard`) for the editor's menu Cut, Copy and Paste, which
 * have no clipboard event to take it from. Where the browser refuses (no permission, an insecure
 * page) or takes too long, the editor pastes its own last copy instead.
 */
export function browserClipboard(
  clipboard: Clipboard | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.clipboard,
): EditorClipboard {
  const Item = typeof ClipboardItem === 'undefined' ? undefined : ClipboardItem;
  return {
    // Copy as image: `ClipboardItem` with PNG, in browsers that have it (Chromium, Safari 13.1+,
    // Firefox 127+), on a secure page.
    canWriteImage() {
      if (!Item || typeof clipboard?.write !== 'function') return false;
      return typeof Item.supports === 'function' ? Item.supports('image/png') : true;
    },
    async writeImage(png) {
      if (!Item || !clipboard?.write) throw new Error('no image clipboard');
      // The item is made at once with the picture still to come: Safari only takes a write
      // started inside the click.
      await clipboard.write([new Item({ 'image/png': png })]);
    },
    async write(text) {
      await clipboard?.writeText(text);
    },
    async read() {
      if (!clipboard?.readText) return null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), CLIPBOARD_READ_TIMEOUT);
      });
      try {
        return await Promise.race([clipboard.readText(), late]);
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
