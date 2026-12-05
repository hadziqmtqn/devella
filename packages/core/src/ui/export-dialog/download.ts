// Saving an exported file: a download link clicked from script, as the browser's own download.

/** Starts the download of `file` under its name. */
export function saveFile(doc: Document, file: File): void {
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
