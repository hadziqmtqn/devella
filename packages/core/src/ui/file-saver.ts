// Saving the files the built-in UI makes (an export, Save as .devella file): the host's way (the
// `fileSaver` editor option) or, without one, as the browser's own download, through a link clicked
// from script.

/**
 * Saves a file the built-in UI made, for the `fileSaver` editor option: an export (PNG, JPG, PDF,
 * or a ZIP of pages) or a `.devella` file. `file.name` is the name it would be downloaded under.
 * Names repeat, such as when a page is exported twice, and calls can overlap: do not replace the
 * older file.
 *
 * The UI waits for the promise before it says that the file is saved. Throw or reject when it could
 * not be: the UI says so, and the export dialog stays open to try again.
 */
export type FileSaver = (file: File) => void | Promise<void>;

/** The host's `fileSaver`, else a download. */
export function uiFileSaver(root: HTMLElement, fileSaver: FileSaver | undefined): FileSaver {
  return fileSaver ?? ((file) => downloadFile(root.ownerDocument, file));
}

/**
 * Downloads `file` under its name, as the built-in UI does without a `fileSaver`. A page cannot
 * tell whether that worked: the web views of some apps ignore it.
 */
export function downloadFile(doc: globalThis.Document, file: File): void {
  const win = doc.defaultView;
  if (!win) return;
  const url = win.URL.createObjectURL(file);
  const link = doc.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  link.style.display = 'none';
  doc.body.append(link);
  link.click();
  link.remove();
  // Late enough for every engine to have started reading it.
  win.setTimeout(() => win.URL.revokeObjectURL(url), 60_000);
}
