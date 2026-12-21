// What the Library shows under each tab: for Icons and Logos the matching icons of the registered
// packs, a page at a time, then each icon source with a button that searches it (network use only
// when asked); for My assets the pictures this document already has. Tiles are buttons with the
// icon as an image (pack text is never put into the page, CLAUDE.md rule 3). Only the public
// editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { IconSourceItem } from '../../library/registry';
import type { Point } from '../../model/geometry';

export type LibraryTab = 'icons' | 'logos' | 'mine';

/** Icons shown at first, and added by each Show more. */
const PAGE = 120;

/** A tile's item: placed by `place`, described by `info`. */
interface Tile {
  place(at?: Point): void;
  info: string;
}

/** SVG text as an image URL, `currentColor` drawn in `color`. */
export function svgDataUrl(svg: string, color: string): string {
  const painted = svg.replace(/currentColor/g, color);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(painted)}`;
}

export class LibraryContent {
  readonly element: HTMLElement;
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #doc: Document;
  readonly #tiles = new WeakMap<HTMLElement, Tile>();
  #shown = PAGE;
  #urls: string[] = [];
  // Results from icon sources for the current query, by source id; a string is a message.
  #found = new Map<string, IconSourceItem[] | string>();
  #searching: AbortController | null = null;
  #key = '';

  /** `describe` writes the line about the icon under the pointer or focus. */
  constructor(editor: Editor, t: Translate, doc: Document, describe: (text: string) => void) {
    this.#editor = editor;
    this.#t = t;
    this.#doc = doc;
    this.element = doc.createElement('div');
    this.element.className = 'devella-library-body';
    this.element.addEventListener('click', (event) => {
      const tile = this.tileAt(event.target);
      if (tile && tile.getAttribute('aria-disabled') !== 'true') this.#tiles.get(tile)?.place();
    });
    const describeTile = (event: Event) => {
      const tile = this.tileAt(event.target);
      if (tile) describe(this.#tiles.get(tile)?.info ?? '');
    };
    this.element.addEventListener('pointerover', describeTile);
    this.element.addEventListener('focusin', describeTile);
    this.element.addEventListener('keydown', (event) => this.#arrows(event));
  }

  /** The tile `target` is in, if any. */
  tileAt(target: EventTarget | null): HTMLElement | null {
    const el = (target as Element | null)?.closest?.('.devella-library-item');
    return el && this.element.contains(el) ? (el as HTMLElement) : null;
  }

  /** Places the item of `tile` at world point `at`. */
  drop(tile: HTMLElement, at: Point): void {
    this.#tiles.get(tile)?.place(at);
  }

  /** Shows `tab`'s items for `query`; a new tab or query starts again from the first page. */
  render(tab: LibraryTab, query: string, color: string): void {
    const key = `${tab}\n${query}`;
    if (key !== this.#key) {
      this.#key = key;
      this.#shown = PAGE;
      this.#found.clear();
      this.#searching?.abort();
      this.#searching = null;
    }
    for (const url of this.#urls) URL.revokeObjectURL?.(url);
    this.#urls = [];
    const parts = tab === 'mine' ? this.#assets(query, color) : this.#icons(tab, query, color);
    this.element.replaceChildren(...parts);
    // One tile takes Tab; arrows move from there.
    this.element.querySelector<HTMLElement>('.devella-library-item')?.setAttribute('tabindex', '0');
  }

  /** Moves focus to the first tile; false when there is none. */
  focusFirst(): boolean {
    const first = this.element.querySelector<HTMLElement>('.devella-library-item');
    first?.focus();
    return first !== null;
  }

  destroy(): void {
    this.#searching?.abort();
    for (const url of this.#urls) URL.revokeObjectURL?.(url);
  }

  #icons(kind: 'icons' | 'logos', query: string, color: string): Node[] {
    const editor = this.#editor;
    const t = this.#t;
    const parts: Node[] = [];
    const packs = editor.getIconPacks().filter((p) => p.kind === kind);
    const usable = editor.canInsertIcons();
    if (!usable) parts.push(this.#note(t('library.unavailable')));
    if (packs.length === 0) parts.push(this.#note(t(`library.empty.${kind}`)));
    else {
      const names = new Map(packs.map((p) => [p.prefix, p]));
      const { icons, total } = editor.searchIcons(query, { kind, limit: this.#shown });
      if (total === 0) parts.push(this.#note(t('library.noMatch', { query })));
      const grid = this.#grid();
      for (const { pack, name } of icons) {
        const svg = editor.getIconPreview(pack, name);
        const info = names.get(pack);
        if (!svg || !info) continue;
        const details = [name, info.name];
        const license = info.license?.spdx ?? info.license?.title;
        if (license) details.push(t('library.license', { license }));
        if (info.author) details.push(t('library.author', { author: info.author.name }));
        grid.append(
          this.#tile(name, svgDataUrl(svg, color), details.join(' · '), !usable, (at) => {
            void editor.insertIcon(pack, name, at ? { at } : {});
          }),
        );
      }
      if (grid.childElementCount > 0) parts.push(grid);
      if (total > icons.length) {
        const more = this.#button('devella-library-more', t('library.more'));
        more.addEventListener('click', () => {
          this.#shown += PAGE;
          this.render(kind, query, color);
        });
        parts.push(more);
      }
    }
    if (query.trim()) {
      for (const source of editor.getIconSources()) {
        parts.push(...this.#source(source, kind, query, color, usable));
      }
    }
    return parts;
  }

  // An icon source: a button that searches it, then what it found.
  #source(
    source: { id: string; label: string },
    kind: 'icons' | 'logos',
    query: string,
    color: string,
    usable: boolean,
  ): Node[] {
    const t = this.#t;
    const editor = this.#editor;
    const head = this.#doc.createElement('div');
    head.className = 'devella-library-section';
    head.textContent = source.label;
    const found = this.#found.get(source.id);
    if (found === undefined) {
      const ask = this.#button(
        'devella-library-source',
        t('library.source.search', { source: source.label }),
      );
      ask.setAttribute('data-source', source.id);
      ask.addEventListener('click', () => {
        this.#found.set(source.id, t('library.source.searching', { source: source.label }));
        this.render(kind, query, color);
        this.#searching?.abort();
        const controller = new AbortController();
        this.#searching = controller;
        editor
          .searchIconSource(source.id, query, { signal: controller.signal })
          .then(
            (items) => {
              this.#found.set(
                source.id,
                items.length > 0 ? items : t('library.source.none', { source: source.label }),
              );
            },
            () => {
              this.#found.set(source.id, t('library.source.failed', { source: source.label }));
            },
          )
          .finally(() => {
            if (controller.signal.aborted) return;
            this.render(kind, query, color);
          });
      });
      return [head, ask];
    }
    if (typeof found === 'string') return [head, this.#note(found)];
    const grid = this.#grid();
    for (const item of found) {
      const preview = item.preview ?? '';
      const src = preview.trimStart().startsWith('<') ? svgDataUrl(preview, color) : preview;
      const details = [item.name, item.set ?? source.label];
      if (item.license) details.push(t('library.license', { license: item.license }));
      grid.append(
        this.#tile(item.name, src, details.join(' · '), !usable, (at) => {
          void editor.insertSourceIcon(source.id, item, at ? { at } : {});
        }),
      );
    }
    return [head, grid];
  }

  // The pictures this document has, newest last as they came.
  #assets(query: string, color: string): Node[] {
    const editor = this.#editor;
    const t = this.#t;
    const q = query.trim().toLowerCase();
    const assets = Object.values(editor.getDocument().assets).filter((a) => {
      if (!q) return true;
      return `${a.name} ${a.source?.icon ?? ''} ${a.source?.pack ?? ''}`.toLowerCase().includes(q);
    });
    if (assets.length === 0) {
      return [this.#note(t(q ? 'library.noMatch' : 'library.empty.mine', { query }))];
    }
    const grid = this.#grid();
    assets.forEach((asset, i) => {
      const label = asset.source?.icon ?? (asset.name || t('library.asset', { index: i + 1 }));
      const details = [label];
      if (asset.source?.license)
        details.push(t('library.license', { license: asset.source.license }));
      const tile = this.#tile(label, '', details.join(' · '), false, (at) => {
        editor.insertAsset(asset.id, at ? { at } : {});
      });
      grid.append(tile);
      const img = tile.querySelector('img');
      void editor.getAssetFile(asset.id).then(async (file) => {
        if (!file || !img) return;
        // A one-colour SVG is drawn in the panel's colour, as the icons are.
        if (asset.kind === 'svg' && asset.monochrome) {
          const text = await file.text();
          if (this.element.contains(tile)) img.src = svgDataUrl(text, color);
          return;
        }
        if (!this.element.contains(tile)) return;
        const url = URL.createObjectURL(file);
        this.#urls.push(url);
        img.src = url;
      });
    });
    return [grid];
  }

  #tile(
    label: string,
    src: string,
    info: string,
    disabled: boolean,
    place: (at?: Point) => void,
  ): HTMLElement {
    const button = this.#button('devella-library-item', '');
    button.setAttribute('aria-label', label);
    button.title = label;
    button.tabIndex = -1;
    if (disabled) button.setAttribute('aria-disabled', 'true');
    const img = this.#doc.createElement('img');
    img.alt = '';
    img.draggable = false;
    if (src) img.src = src;
    button.append(img);
    this.#tiles.set(button, { place, info });
    return button;
  }

  #grid(): HTMLElement {
    const grid = this.#doc.createElement('div');
    grid.className = 'devella-library-grid';
    return grid;
  }

  #note(text: string): HTMLElement {
    const p = this.#doc.createElement('p');
    p.className = 'devella-library-note';
    p.textContent = text;
    return p;
  }

  #button(className: string, text: string): HTMLButtonElement {
    const button = this.#doc.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    return button;
  }

  // Arrow keys move between tiles, six to a row; Home and End go to the ends.
  #arrows(event: KeyboardEvent): void {
    const tile = this.tileAt(event.target);
    if (!tile) return;
    const tiles = [...this.element.querySelectorAll<HTMLElement>('.devella-library-item')];
    const at = tiles.indexOf(tile);
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -6,
      ArrowDown: 6,
    };
    let next = at;
    if (event.key in step) next = at + (step[event.key] ?? 0);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tiles.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    tiles[Math.min(Math.max(next, 0), tiles.length - 1)]?.focus();
  }
}
