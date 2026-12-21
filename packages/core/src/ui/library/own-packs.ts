// The user's own icon packs in the Library (#260), under the Icons tab: making one from SVG files,
// a folder or a ZIP (picked here, or dropped on the panel), naming it, and renaming or removing
// the packs made. The pack itself is made by `makeIconPack` (core); only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { MAX_PACK_ICONS, MAX_SVG_BYTES, type SvgFileProblem } from '../../library/convert';
import type { IconPackInfo } from '../../library/registry';
import { type Gathered, pickFiles } from './gather';

/** The pieces of the Library the section is built from. */
export interface OwnKit {
  note(text: string): HTMLElement;
  button(className: string, text: string): HTMLButtonElement;
  /** Draws the Library again. */
  rerender(): void;
}

const PROBLEMS: readonly SvgFileProblem[] = [
  'not-svg',
  'unusable',
  'duplicate',
  'too-large',
  'too-many',
];

type State =
  | { step: 'idle' }
  | { step: 'naming'; gathered: Gathered }
  | { step: 'making' }
  | { step: 'done'; lines: string[] };

export class OwnPackSection {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #doc: Document;
  readonly #kit: OwnKit;
  #state: State = { step: 'idle' };
  // The pack being renamed, or asked about before it is removed.
  #renaming: string | null = null;
  #removing: string | null = null;

  constructor(editor: Editor, t: Translate, doc: Document, kit: OwnKit) {
    this.#editor = editor;
    this.#t = t;
    this.#doc = doc;
    this.#kit = kit;
  }

  /** Offers files gathered elsewhere (a drop on the panel) for a new pack. */
  offer(gathered: Gathered): void {
    this.#state =
      gathered.files.length > 0
        ? { step: 'naming', gathered }
        : { step: 'done', lines: [this.#t('library.own.none')] };
    this.#kit.rerender();
  }

  /** What goes above the icons: the naming step, or what the last pack made said. */
  top(): Node[] {
    const state = this.#state;
    if (state.step === 'naming') return [this.#nameForm(state.gathered)];
    if (state.step === 'making') return [this.#kit.note(this.#t('library.own.making'))];
    if (state.step === 'done') {
      const box = this.#box('devella-library-made');
      box.setAttribute('role', 'status');
      box.append(...state.lines.map((line) => this.#kit.note(line)));
      const ok = this.#kit.button('devella-library-off', this.#t('library.own.dismiss'));
      ok.addEventListener('click', () => this.#set({ step: 'idle' }));
      box.append(ok);
      return [box];
    }
    return [];
  }

  /** What goes below the icons: the user's packs, and the buttons that make one. */
  bottom(usable: boolean): Node[] {
    const t = this.#t;
    const kit = this.#kit;
    const head = this.#doc.createElement('div');
    head.className = 'devella-library-section';
    head.textContent = t('library.own.title');
    const parts: Node[] = [head];
    for (const pack of this.#editor.getIconPacks().filter((p) => p.own)) {
      parts.push(this.#row(pack));
    }
    // The Icons tab already says why icons can't be added.
    if (!usable) return parts;
    const add = this.#box('devella-library-add');
    const files = kit.button('devella-library-source', t('library.own.files'));
    files.addEventListener('click', () => void this.#pick(false));
    const folder = kit.button('devella-library-source', t('library.own.folder'));
    folder.addEventListener('click', () => void this.#pick(true));
    add.append(files, folder);
    const limits = t('library.own.limits', {
      icons: MAX_PACK_ICONS,
      size: Math.round(MAX_SVG_BYTES / 1024),
    });
    parts.push(add, kit.note(`${t('library.own.drop')} ${limits}`));
    return parts;
  }

  #set(state: State): void {
    this.#state = state;
    this.#kit.rerender();
  }

  async #pick(folder: boolean): Promise<void> {
    const gathered = await pickFiles(this.#doc, folder);
    if (gathered.files.length > 0) this.offer(gathered);
  }

  #box(className: string): HTMLElement {
    const box = this.#doc.createElement('div');
    box.className = className;
    return box;
  }

  #input(value: string, label: string): HTMLInputElement {
    const input = this.#doc.createElement('input');
    input.type = 'text';
    input.className = 'devella-library-name';
    input.value = value;
    input.maxLength = 60;
    input.setAttribute('aria-label', label);
    // Typing here is not a shortcut; Esc still reaches the panel.
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') event.stopPropagation();
    });
    return input;
  }

  #nameForm(gathered: Gathered): HTMLElement {
    const t = this.#t;
    const kit = this.#kit;
    const form = this.#doc.createElement('form');
    form.className = 'devella-library-made';
    const input = this.#input(gathered.name || t('library.own.defaultName'), t('library.own.name'));
    const create = kit.button('devella-library-source', t('library.own.create'));
    create.type = 'submit';
    const cancel = kit.button('devella-library-off', t('library.own.cancel'));
    cancel.addEventListener('click', () => this.#set({ step: 'idle' }));
    form.append(
      kit.note(t('library.own.found', { count: gathered.files.length })),
      input,
      create,
      cancel,
    );
    if (gathered.truncated)
      form.append(kit.note(t('library.own.truncated', { icons: MAX_PACK_ICONS })));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#make(gathered, input.value);
    });
    queueMicrotask(() => input.select?.());
    return form;
  }

  async #make(gathered: Gathered, name: string): Promise<void> {
    const t = this.#t;
    this.#set({ step: 'making' });
    let lines: string[];
    try {
      const { pack, problems, saved } = await this.#editor.makeIconPack(gathered.files, { name });
      lines = pack
        ? [t('library.own.made', { count: pack.total, name: pack.name })]
        : [t('library.own.none')];
      for (const problem of PROBLEMS) {
        const count = problems.filter((p) => p.problem === problem).length;
        if (count > 0) {
          lines.push(
            t(`library.own.problem.${problem}`, {
              count,
              icons: MAX_PACK_ICONS,
              size: Math.round(MAX_SVG_BYTES / 1024),
            }),
          );
        }
      }
      if (pack && !saved) lines.push(t('library.own.notSaved'));
    } catch {
      lines = [t('library.own.failed')];
    }
    this.#set({ step: 'done', lines });
  }

  // One of the user's packs: its name and size, Rename and Remove (asked first).
  #row(pack: IconPackInfo): HTMLElement {
    const t = this.#t;
    const kit = this.#kit;
    const row = this.#box('devella-library-pack');
    row.setAttribute('data-pack', pack.prefix);
    const vars = { name: pack.name };
    if (this.#renaming === pack.prefix) {
      const form = this.#doc.createElement('form');
      const input = this.#input(pack.name, t('library.own.renameLabel', vars));
      const save = kit.button('devella-library-off', t('library.own.save'));
      save.type = 'submit';
      const cancel = kit.button('devella-library-off', t('library.own.cancel'));
      cancel.addEventListener('click', () => {
        this.#renaming = null;
        this.#kit.rerender();
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        this.#renaming = null;
        void this.#editor.renameIconPack(pack.prefix, input.value);
      });
      form.append(input, save, cancel);
      row.append(form);
      queueMicrotask(() => input.select?.());
      return row;
    }
    if (this.#removing === pack.prefix) {
      const remove = kit.button('devella-library-danger', t('library.own.remove'));
      remove.setAttribute('aria-label', t('library.own.removeLabel', vars));
      remove.addEventListener('click', () => {
        this.#removing = null;
        void this.#editor.removeIconPack(pack.prefix);
      });
      const cancel = kit.button('devella-library-off', t('library.own.cancel'));
      cancel.addEventListener('click', () => {
        this.#removing = null;
        this.#kit.rerender();
      });
      row.append(kit.note(t('library.own.confirm', vars)), remove, cancel);
      return row;
    }
    const label = this.#doc.createElement('span');
    label.className = 'devella-library-pack-name';
    label.textContent = `${pack.name} · ${t('library.count', { count: pack.total })}`;
    const rename = kit.button('devella-library-off', t('library.own.rename'));
    rename.setAttribute('aria-label', t('library.own.renameLabel', vars));
    rename.addEventListener('click', () => {
      this.#renaming = pack.prefix;
      this.#removing = null;
      this.#kit.rerender();
    });
    const remove = kit.button('devella-library-off', t('library.own.remove'));
    remove.setAttribute('aria-label', t('library.own.removeLabel', vars));
    remove.addEventListener('click', () => {
      this.#removing = pack.prefix;
      this.#renaming = null;
      this.#kit.rerender();
    });
    row.append(label, rename, remove);
    return row;
  }
}
