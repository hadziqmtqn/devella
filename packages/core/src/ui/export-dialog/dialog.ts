// The export dialog's behaviour (spec, Ekspor, impor, dan lisensi): it opens on the scope that
// fits (the selection, else the page most in view) or the one asked for, keeps the format,
// quality and background between openings, shows a preview of the result, and exports, or copies
// the picture where the browser allows it. It closes once the file is saved (ui/file-saver.ts).
// Esc, Cancel, × or a click beside it close it too, and so does another document being loaded, but
// none of them stops a save under way: if that fails, a message says so. Only the public editor API
// is used.

import type { Editor } from '../../api';
import type { ExportScope } from '../../export/scope';
import type { Translate } from '../../i18n';
import { pageOrder } from '../../pages/layout';
import { onlyViewport } from '../../render/arrange';
import type { FileSaver } from '../file-saver';
import { focusIsElsewhere, hasFocus } from '../focus';
import type { ExportRequest } from '../state';
import {
  BACKGROUNDS,
  copies,
  type ExportChoice,
  exportOptions,
  FIRST_CHOICE,
  FORMATS,
  infoText,
  SCALES,
  SCOPES,
  settle,
  showsBackground,
  showsQuality,
} from './model';
import { buildDialog, type DialogParts } from './view';

/** The longest side of the preview picture, px. */
const PREVIEW_SIDE = 520;

/** What the dialog asks of the UI around it. */
export interface ExportHost {
  /** Saves the exported file (ui/file-saver.ts). */
  save: FileSaver;
  /** Shows a short message: an export or a copy failed after its dialog was closed. */
  notify(text: string): void;
}

export class ExportDialog {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #host: ExportHost;
  readonly #parts: DialogParts;
  #choice: ExportChoice = { ...FIRST_CHOICE };
  /** Counts previews asked for, so a late one does not replace a newer one. */
  #previewRun = 0;
  #previewUrl: string | null = null;
  /** Exporting or copying, for this opening of the dialog. */
  #busy = false;
  /** Counts openings, so what ends late leaves a dialog opened again meanwhile alone. */
  #openings = 0;
  /** The id of the document it was opened on. */
  #of = '';
  /** That document as it is in the preview. */
  #shown: ReturnType<Editor['getDocument']>;
  readonly #offs: (() => void)[];

  constructor(root: HTMLElement, editor: Editor, t: Translate, host: ExportHost) {
    this.#editor = editor;
    this.#shown = editor.getDocument();
    this.#t = t;
    this.#host = host;
    const doc = root.ownerDocument;
    const parts = buildDialog(
      doc,
      t,
      [
        {
          name: 'scope',
          label: t('export.scope'),
          options: SCOPES.map((value) => ({ value, label: t(`export.scope.${value}`) })),
        },
        {
          name: 'format',
          label: t('export.format'),
          options: FORMATS.map((value) => ({ value, label: t(`export.format.${value}`) })),
        },
        {
          name: 'scale',
          label: t('export.quality'),
          options: SCALES.map((value) => ({
            value: String(value),
            label: t('export.scale', { scale: value }),
          })),
        },
        {
          name: 'background',
          label: t('export.background'),
          options: BACKGROUNDS.map((value) => ({
            value,
            label: t(`export.background.${value}`),
          })),
        },
      ],
      (row, value) => this.#choose(row, value),
    );
    this.#parts = parts;
    root.append(parts.backdrop);

    parts.close.addEventListener('click', () => this.close());
    parts.cancel.addEventListener('click', () => this.close());
    parts.go.addEventListener('click', () => void this.#export());
    parts.copy.addEventListener('click', () => void this.#copy());
    parts.backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === parts.backdrop) this.close();
    });
    parts.dialog.addEventListener('keydown', (event) => this.#key(event));
    // An SVG that cannot be drawn: an empty preview, not the browser's broken picture.
    parts.preview.addEventListener('error', () => this.#setPreview(null));
    // `draw` tells of another document first, as the host sets how long `change` waits. Not always:
    // a page in the background draws nothing.
    this.#offs = [
      editor.on('draw', () => void this.#isCurrent()),
      editor.on('change', () => this.#refresh()),
    ];
  }

  get isOpen(): boolean {
    return !this.#parts.backdrop.hidden;
  }

  /**
   * Opens on `request`'s scope, or on the one that fits what is selected and in view. Does nothing
   * while it is open and busy with this document, so that what it is doing goes on.
   */
  open(request: ExportRequest = {}): void {
    if (this.#isCurrent() && this.#busy) return;
    this.#openings += 1;
    this.#of = this.#editor.getDocument().id;
    this.#setBusy(false);
    const start = request.scope ? request : this.#editor.getExportScope();
    this.#choice = { ...this.#choice, scope: start.scope ?? 'page' };
    delete this.#choice.sheet; // the page of the last time
    this.#choice.ids = this.#editor.getSelection();
    if (start.sheet) this.#choice.sheet = start.sheet;
    else if (this.#choice.scope === 'page') {
      const fit = this.#editor.getExportScope();
      if (fit.sheet) this.#choice.sheet = fit.sheet;
    }
    this.#parts.status.textContent = '';
    this.#parts.backdrop.hidden = false;
    this.#update();
    this.#focusStart();
  }

  close(): void {
    if (!this.isOpen) return;
    // A save can end long after the click, while the user types somewhere else on the page.
    const elsewhere = focusIsElsewhere(this.#parts.dialog);
    this.#parts.backdrop.hidden = true;
    this.#previewRun += 1;
    this.#setPreview(null);
    if (!elsewhere) this.#editor.focus();
  }

  destroy(): void {
    for (const off of this.#offs) off();
    this.#parts.backdrop.hidden = true; // no longer open for what is still under way
    this.#previewRun += 1;
    this.#setPreview(null);
    this.#parts.backdrop.remove();
  }

  // Whether it is open, and the document is the one it was opened on. Another one closes it: what was
  // chosen, and what is being saved, is of the one that is gone.
  #isCurrent(): boolean {
    if (this.isOpen && this.#editor.getDocument().id !== this.#of) this.close();
    return this.isOpen;
  }

  // The document has changed: a picture has landed, or the host has loaded a newer version of it. Not
  // while a file is made, which a preview would keep waiting (see `#preview`); `#ended` does it then.
  // Nor is there a new `preview` when one is about to be.
  #refresh(preview = true): void {
    if (!this.#isCurrent() || this.#busy) return;
    if (onlyViewport(this.#shown, this.#editor.getDocument())) return;
    // What it says is about the document before.
    this.#parts.status.textContent = '';
    // The button with the focus may not be there any more. The focus stays in the dialog then: without
    // it, the dialog gets no keys.
    const { dialog } = this.#parts;
    const active = () => (dialog.getRootNode() as Document | ShadowRoot).activeElement;
    const focused = hasFocus(dialog) ? (active() as HTMLButtonElement | null) : null;
    this.#update(preview);
    if (focused && (focused.disabled || focused.offsetParent === null)) this.#focusStart();
  }

  // Before a file is made: catches up with a change `change` has not told of yet. Whether the file
  // can be made: not when there is nothing to export any more, or when it would be of another page or
  // scope than the dialog showed. That is shown first, for the user to press again.
  #ready(): boolean {
    if (this.#busy) return false;
    const { scope, sheet } = this.#choice;
    this.#refresh(false);
    const same = this.#choice.scope === scope && this.#choice.sheet === sheet;
    if (same && !this.#parts.go.disabled) return this.isOpen;
    this.#refresh();
    return false;
  }

  // On the chosen scope; on Cancel when there is nothing to export.
  #focusStart(): void {
    const { scope, go, cancel } = this.#parts;
    const chosen = scope.row.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    const start = [chosen, go].find((button) => button && !button.disabled) ?? cancel;
    start.focus({ preventScroll: true });
  }

  #available = (scope: ExportScope) =>
    this.#editor.measureExport(exportOptions({ ...this.#choice, scope })) !== null;
  #hasPage = (id: string) => this.#editor.getDocument().sheets.some((sheet) => sheet.id === id);

  #choose(row: string, value: string): void {
    if (!this.#isCurrent()) return;
    const choice = { ...this.#choice };
    if (row === 'scope') {
      choice.scope = value as ExportScope;
      if (choice.scope === 'page' && !choice.sheet) {
        const fit = this.#editor.getExportScope();
        if (fit.sheet) choice.sheet = fit.sheet;
      }
    } else if (row === 'format') choice.format = value as ExportChoice['format'];
    else if (row === 'scale') choice.scale = Number(value);
    else if (row === 'background') choice.background = value as ExportChoice['background'];
    this.#choice = choice;
    this.#parts.status.textContent = '';
    this.#update();
  }

  #update(preview = true): void {
    const parts = this.#parts;
    const choice = settle(this.#choice, this.#available, this.#hasPage);
    this.#choice = choice;
    for (const scope of SCOPES) parts.scope.enable(scope, this.#available(scope));
    parts.background.enable('transparent', choice.format === 'png');
    parts.scope.show(choice.scope);
    parts.format.show(choice.format);
    parts.scale.show(String(choice.scale));
    parts.background.show(choice.background);
    parts.scale.row.hidden = !showsQuality(choice);
    parts.background.row.hidden = !showsBackground(choice);

    const measure = this.#editor.measureExport(exportOptions(choice));
    // The page in the preview is the one that is saved, whatever is in view by then.
    if (choice.scope === 'page' && measure?.sheet) choice.sheet = measure.sheet;
    parts.info.textContent = infoText(choice, measure, this.#t);
    parts.go.disabled = !measure;
    parts.copy.hidden = !copies(choice) || !this.#editor.canCopyImage();
    parts.copy.disabled = !measure;
    const many = choice.scope === 'pages' && (measure?.pages ?? 0) > 1;
    parts.badge.hidden = !many;
    if (many) parts.badge.textContent = this.#t('export.pages', { count: measure?.pages ?? 0 });
    if (preview) void this.#preview(choice, measure);
  }

  // A small picture of the result: for all pages, the first page. It is the SVG that `export` would
  // draw, shown as it is: a picture made of it for every option changed takes a slow phone seconds,
  // and keeps the export itself waiting (#311).
  async #preview(choice: ExportChoice, measure: ReturnType<Editor['measureExport']>) {
    const run = ++this.#previewRun;
    this.#shown = this.#editor.getDocument();
    if (!measure) {
      this.#setPreview(null);
      return;
    }
    const options = exportOptions(choice);
    if (choice.scope === 'pages') {
      options.scope = 'page';
      const first = pageOrder(this.#editor.getDocument())[0];
      if (first) options.sheet = first.id;
    }
    const scale = Math.min(2, PREVIEW_SIDE / Math.max(measure.width, measure.height, 1));
    try {
      const [svg] = await this.#editor.exportSvg({ ...options, scale, preview: true });
      if (run !== this.#previewRun) return;
      this.#setPreview(svg ?? null);
      // Only a PNG can be see-through: the others get white under them (export/raster.ts).
      this.#parts.preview.style.background = choice.format === 'png' ? '' : '#ffffff';
    } catch {
      if (run === this.#previewRun) this.#setPreview(null);
    }
  }

  #setPreview(svg: string | null): void {
    const win = this.#parts.preview.ownerDocument.defaultView;
    if (this.#previewUrl) win?.URL.revokeObjectURL(this.#previewUrl);
    this.#previewUrl =
      svg && win ? win.URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : null;
    if (this.#previewUrl) this.#parts.preview.src = this.#previewUrl;
    else this.#parts.preview.removeAttribute('src');
  }

  // Not `disabled` while busy: the button just pressed would lose the focus, and the dialog its
  // keys (Esc, Tab, Enter to try again). `#export` and `#copy` do nothing then.
  #setBusy(busy: boolean): void {
    const { go, copy } = this.#parts;
    this.#busy = busy;
    go.textContent = this.#t(busy ? 'export.preparing' : 'export.go');
    for (const button of [go, copy]) button.setAttribute('aria-disabled', String(busy));
  }

  // The file is made, or it is not to be: the dialog says so, and shows what changed meanwhile.
  #ended(message: string): void {
    this.#setBusy(false);
    this.#refresh();
    this.#parts.status.textContent = message;
  }

  async #export(): Promise<void> {
    if (!this.#ready()) return;
    const opening = this.#openings;
    this.#setBusy(true);
    this.#parts.status.textContent = '';
    const problem = await this.#save();
    if (!this.#isCurrent() || opening !== this.#openings) {
      if (problem) this.#host.notify(problem);
      return;
    }
    if (problem) {
      this.#ended(problem);
      return;
    }
    this.#setBusy(false);
    this.close();
  }

  /** Makes the file and has it saved. Returns what to tell the user when that fails. */
  async #save(): Promise<string | undefined> {
    let file: File;
    try {
      file = await this.#editor.export(exportOptions(this.#choice));
    } catch {
      return this.#t('export.failed');
    }
    try {
      await this.#host.save(file);
    } catch {
      return this.#t('export.saveFailed');
    }
  }

  // Not async before the write: Safari takes a clipboard write only inside the click.
  #copy(): Promise<void> {
    if (!this.#ready()) return Promise.resolve();
    const opening = this.#openings;
    const copying = this.#editor.copyImage(exportOptions(this.#choice));
    this.#setBusy(true);
    return copying.then((ok) => {
      if (!this.#isCurrent() || opening !== this.#openings) {
        if (!ok) this.#host.notify(this.#t('export.copyFailed'));
        return;
      }
      this.#ended(this.#t(ok ? 'export.copied' : 'export.copyFailed'));
    });
  }

  #key(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    // The editor's own keys stay out while the dialog is open.
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    // Focus stays in the dialog.
    const focusable = [...this.#parts.dialog.querySelectorAll<HTMLElement>('button')].filter(
      (b) => !(b as HTMLButtonElement).disabled && b.tabIndex >= 0 && b.offsetParent !== null,
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.#parts.dialog.ownerDocument.activeElement;
    const shadowActive = (this.#parts.dialog.getRootNode() as Document | ShadowRoot).activeElement;
    const at = shadowActive ?? active;
    if (event.shiftKey && at === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first?.focus();
    }
  }
}
