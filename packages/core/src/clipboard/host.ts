// The system clipboard is browser-only, so core does not touch it: a host passes one in
// (`@devella/web` does). Without one, cut, copy and paste still work inside the editor through
// the copy it keeps in memory.

/** The system clipboard, as a host passes it to `createEditor`: plain text, and PNG for Copy as image. */
export interface EditorClipboard {
  /** Puts `text` on the clipboard. A rejected promise only means it isn't there. */
  write(text: string): void | Promise<void>;
  /**
   * The clipboard's text: null or '' when it is empty or can't be read. Only menu items read it;
   * keyboard paste takes the text from the browser's own paste event.
   */
  read(): string | null | Promise<string | null>;
  /**
   * Whether `writeImage` can put a PNG on this clipboard here (the browser has `ClipboardItem`
   * and takes PNG). Without it, Copy as image is not offered.
   */
  canWriteImage?(): boolean;
  /**
   * Puts a PNG on the clipboard. Called at once, inside the click that asked, with the picture
   * still being drawn: Safari only lets a page write in the click itself. Rejects when the
   * browser refuses.
   */
  writeImage?(png: Promise<Blob>): Promise<void>;
}
