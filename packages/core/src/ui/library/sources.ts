// Icon sources in the Library (#259, #261): sources that search elsewhere, listed under the packs'
// icons while there is a query. A source that searches over the network (`online`) is off until the
// user turns it on here, after being told where searches go and that icons come under their own
// licences; that choice is kept in the UI's preferences. Once on, it is searched shortly after the
// user stops typing. Other sources are searched from a button. Only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { IconSourceInfo, IconSourceItem } from '../../library/registry';
import type { Point } from '../../model/geometry';
import type { PreferenceStorage } from '../storage';

/** How long after the last key an online source is searched. */
const SETTLE_MS = 350;

const onlineKey = (id: string) => `devella.library.online.${id}`;

/** The pieces of the Library the sections are built from. */
export interface SourceKit {
  tile(
    label: string,
    src: string,
    info: string,
    disabled: boolean,
    place: (at?: Point) => void,
  ): HTMLElement;
  grid(): HTMLElement;
  note(text: string): HTMLElement;
  button(className: string, text: string): HTMLButtonElement;
  /** The SVG text as an image URL, drawn in `color`. */
  image(svg: string, color: string): string;
  /** Draws the Library again (a search finished, a source was turned on or off). */
  rerender(): void;
  /** Shows a short message. */
  notify(text: string): void;
}

export class SourceSections {
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #doc: Document;
  readonly #storage: PreferenceStorage | null;
  readonly #kit: SourceKit;
  // What each source found for the current query; a string is a message.
  readonly #found = new Map<string, IconSourceItem[] | string>();
  // Online sources turned on, when there is no storage to keep it in.
  readonly #on = new Set<string>();
  readonly #searching = new Map<string, AbortController>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    editor: Editor,
    t: Translate,
    doc: Document,
    storage: PreferenceStorage | null,
    kit: SourceKit,
  ) {
    this.#editor = editor;
    this.#t = t;
    this.#doc = doc;
    this.#storage = storage;
    this.#kit = kit;
  }

  /** Forgets what was found: the query or tab changed. */
  reset(): void {
    this.#found.clear();
    for (const controller of this.#searching.values()) controller.abort();
    this.#searching.clear();
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }

  destroy(): void {
    this.reset();
  }

  /** The sections for `query` under tab `kind`. */
  render(kind: 'icons' | 'logos', query: string, color: string, usable: boolean): Node[] {
    if (!query.trim()) return [];
    return this.#editor
      .getIconSources()
      .flatMap((source) => this.#section(source, kind, query, color, usable));
  }

  #isOn(source: IconSourceInfo): boolean {
    if (this.#on.has(source.id)) return true;
    try {
      return this.#storage?.getItem(onlineKey(source.id)) === 'on';
    } catch {
      return false;
    }
  }

  #turn(source: IconSourceInfo, on: boolean): void {
    if (on) this.#on.add(source.id);
    else this.#on.delete(source.id);
    try {
      this.#storage?.setItem(onlineKey(source.id), on ? 'on' : 'off');
    } catch {
      // Kept for this session only.
    }
    this.#found.delete(source.id);
    this.#kit.rerender();
  }

  #section(
    source: IconSourceInfo,
    kind: 'icons' | 'logos',
    query: string,
    color: string,
    usable: boolean,
  ): Node[] {
    const t = this.#t;
    const kit = this.#kit;
    const vars = { source: source.label, host: source.online ?? '' };
    const head = this.#doc.createElement('div');
    head.className = 'devella-library-section';
    const title = this.#doc.createElement('span');
    title.textContent = source.label;
    head.append(title);

    if (source.online && !this.#isOn(source)) {
      const turnOn = kit.button('devella-library-source', t('library.online.turnOn', vars));
      turnOn.setAttribute('data-source', source.id);
      turnOn.addEventListener('click', () => this.#turn(source, true));
      return [head, kit.note(t('library.online.notice', vars)), turnOn];
    }
    if (source.online) {
      const off = kit.button('devella-library-off', t('library.online.turnOff'));
      off.setAttribute('aria-label', t('library.online.turnOffLabel', vars));
      off.addEventListener('click', () => this.#turn(source, false));
      head.append(off);
    }

    const found = this.#found.get(source.id);
    if (found === undefined) {
      if (source.online) {
        // Searched once the user stops typing.
        clearTimeout(this.#timers.get(source.id));
        this.#timers.set(
          source.id,
          setTimeout(() => {
            this.#timers.delete(source.id);
            this.#search(source, kind, query);
          }, SETTLE_MS),
        );
        return [head, kit.note(t('library.source.searching', vars))];
      }
      const ask = kit.button('devella-library-source', t('library.source.search', vars));
      ask.setAttribute('data-source', source.id);
      ask.addEventListener('click', () => this.#search(source, kind, query));
      return [head, ask];
    }
    if (typeof found === 'string') return [head, kit.note(found)];
    const grid = kit.grid();
    for (const item of found) {
      const preview = item.preview ?? '';
      const src = preview.trimStart().startsWith('<') ? kit.image(preview, color) : preview;
      const details = [item.name, item.set ?? source.label];
      if (item.license) details.push(t('library.license', { license: item.license }));
      if (item.attribution) details.push(t('library.attribution'));
      grid.append(
        kit.tile(item.name, src, details.join(' · '), !usable, (at) => {
          // An icon that came but could not be imported is told of by `imageproblem`.
          this.#editor
            .insertSourceIcon(source.id, item, at ? { at } : {})
            .catch(() => kit.notify(t('library.source.failed', vars)));
        }),
      );
    }
    return [head, grid];
  }

  #search(source: IconSourceInfo, kind: 'icons' | 'logos', query: string): void {
    const t = this.#t;
    const vars = { source: source.label };
    this.#found.set(source.id, t('library.source.searching', vars));
    this.#kit.rerender();
    this.#searching.get(source.id)?.abort();
    const controller = new AbortController();
    this.#searching.set(source.id, controller);
    this.#editor
      .searchIconSource(source.id, query, { signal: controller.signal, kind })
      .then(
        (items) => {
          this.#found.set(source.id, items.length > 0 ? items : t('library.source.none', vars));
        },
        () => {
          this.#found.set(source.id, t('library.source.failed', vars));
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) this.#kit.rerender();
      });
  }
}
