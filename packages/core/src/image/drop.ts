// Pictures dropped on the canvas or pasted into it. A drop lands where it was let go; a paste of
// files (a screenshot, a picture copied in a file manager) lands in the middle of the screen.
// Anything else pasted goes on to the editor's own clipboard handling. Browser only.

import type { ClipboardEventHandlers } from '../clipboard/events';
import { screenToWorld } from '../input/viewport';
import type { Document } from '../model';
import type { Point } from '../model/geometry';
import { canvasRect } from '../render/canvas';
import type { Frozen } from '../store';
import { imageFormat } from './processor';

// The files in `data` (a drop's or a paste's), pictures or not: the import says which it left out.
const filesOf = (data: DataTransfer | null | undefined): File[] => Array.from(data?.files ?? []);

const hasFiles = (event: DragEvent) =>
  Array.from(event.dataTransfer?.types ?? []).includes('Files');

export interface DropHost {
  readonly svg: SVGSVGElement;
  document(): Frozen<Document>;
  /** Whether pictures can be imported now (a processor, an editable document). */
  ready(): boolean;
  /** Imports `files` centred on world point `at`. */
  insert(files: File[], at: Point): void;
}

/**
 * Takes picture files dropped on `host.svg`. While files are dragged over it the canvas carries
 * `data-dropping`, which the stylesheet outlines. Returns a function that stops listening.
 */
export function bindImageDrop(host: DropHost): () => void {
  const { svg } = host;
  const leave = () => svg.removeAttribute('data-dropping');
  const over = (event: DragEvent) => {
    if (!hasFiles(event) || !host.ready()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    svg.setAttribute('data-dropping', '');
  };
  const drop = (event: DragEvent) => {
    leave();
    if (!hasFiles(event) || !host.ready()) return;
    event.preventDefault();
    const files = filesOf(event.dataTransfer);
    if (files.length === 0) return;
    const rect = canvasRect(svg);
    const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    host.insert(files, screenToWorld(host.document().viewport, screen));
  };
  svg.addEventListener('dragover', over);
  svg.addEventListener('dragleave', leave);
  svg.addEventListener('drop', drop);
  return () => {
    svg.removeEventListener('dragover', over);
    svg.removeEventListener('dragleave', leave);
    svg.removeEventListener('drop', drop);
    leave();
  };
}

/**
 * `handlers` with pasted picture files imported first: a paste carrying image files imports them
 * (`insert`), any other paste goes to `handlers`. Files that are no pictures go to `insert` too,
 * which says so, unless `handlers` paste the text that came with them.
 */
export function withImagePaste(
  handlers: ClipboardEventHandlers,
  ready: () => boolean,
  insert: (files: File[]) => void,
): ClipboardEventHandlers {
  return {
    // A paste event may carry files the editor's own copy knows nothing of.
    wants: (action) => (action === 'paste' && ready()) || handlers.wants(action),
    run(action, data) {
      const files = action === 'paste' && ready() ? filesOf(data) : [];
      if (files.length === 0) return handlers.run(action, data);
      // Without text, `handlers` would paste the blocks copied before these files.
      const text = data?.getData('text/plain') ?? '';
      const pictures = files.some((file) => imageFormat(file) !== null);
      if (!pictures && text !== '' && handlers.run(action, data)) return true;
      insert(files);
      return true;
    },
  };
}
