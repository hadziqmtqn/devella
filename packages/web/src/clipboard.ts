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
  return {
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
