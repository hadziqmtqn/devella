// What the Library shows under each tab: for Icons and Logos the matching icons of the registered
// packs, a page at a time, then the icon sources (sources.ts); for My assets the pictures this document already has. Tiles are buttons with the
// icon as an image (pack text is never put into the page, CLAUDE.md rule 3). Only the public
// editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { Point } from '../../model/geometry';
import type { PreferenceStorage } from '../storage';
import type { Gathered } from './gather';
import { nextFrame, TileImages } from './images';
import { OwnPackSection } from './own-packs';
import { SourceSections } from './sources';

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
  readonly #sources: SourceSections;
  readonly #own: OwnPackSection;
  readonly #images: TileImages;
  /** The panel is closed: what comes in meanwhile shows when it opens again. */
  #resting = false;
  #key = '';
  #last: [LibraryTab, string, string] = ['icons', '', ''];

  /**
   * `describe` writes the line about the icon under the pointer or focus; `storage` keeps which
   * online sources the user turned on; `notify` shows a short message.
   */
  constructor(
    editor: Editor,
    t: Translate,
    doc: Document,
    describe: (text: string) => void,
    storage: PreferenceStorage | null = null,
    notify: (text: string) => void = () => {},
  ) {
    this.#editor = editor;
    this.#t = t;
    this.#doc = doc;
    const rerender = () => {
      if (this.#resting) return;
      const [tab, query, color] = this.#last;
      this.render(tab, query, color);
    };
    // The window the panel is in now: a host may have moved it to another one.
    this.#images = new TileImages(doc, () => nextFrame(this.element.ownerDocument.defaultView));
    this.#own = new OwnPackSection(editor, t, doc, {
      note: (text) => this.#note(text),
      button: (className, text) => this.#button(className, text),
      rerender,
    });
    this.#sources = new SourceSections(editor, t, doc, storage, {
      tile: (...args) => this.#tile(...args),
      grid: () => this.#grid(),
      note: (text) => this.#note(text),
      button: (className, text) => this.#button(className, text),
      image: svgDataUrl,
      rerender,
      notify,
    });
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

  /** The source of `tile`'s picture, or '' while it has none. */
  picture(tile: HTMLElement): string {
    const img = tile.querySelector('img');
    return img ? this.#images.source(img) : '';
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
      this.#sources.reset();
    }
    this.#last = [tab, query, color];
    for (const url of this.#urls) URL.revokeObjectURL?.(url);
    this.#urls = [];
    this.#images.renew();
    this.#resting = false;
    const parts = tab === 'mine' ? this.#assets(query, color) : this.#icons(tab, query, color);
    this.element.replaceChildren(...parts);
    // One tile takes Tab; arrows move from there.
    this.element.querySelector<HTMLElement>('.devella-library-item')?.setAttribute('tabindex', '0');
  }

  /** The panel closed: nothing is drawn until it opens again (`render`). */
  rest(): void {
    this.#resting = true;
    this.#images.stop();
  }

  /** Offers files dropped on the panel for a new icon pack (shown under Icons). */
  offerPack(gathered: Gathered): void {
    this.#own.offer(gathered);
  }

  /** Moves focus to the first tile; false when there is none. */
  focusFirst(): boolean {
    const first = this.element.querySelector<HTMLElement>('.devella-library-item');
    first?.focus();
    return first !== null;
  }

  destroy(): void {
    this.#sources.destroy();
    this.#images.stop();
    for (const url of this.#urls) URL.revokeObjectURL?.(url);
  }

  #icons(kind: 'icons' | 'logos', query: string, color: string): Node[] {
    const editor = this.#editor;
    const t = this.#t;
    const parts: Node[] = kind === 'icons' ? this.#own.top() : [];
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
    parts.push(...this.#sources.render(kind, query, color, usable));
    if (kind === 'icons' && !query.trim()) parts.push(...this.#own.bottom(usable));
    return parts;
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
        if (!file || !img || this.#resting) return;
        // A one-colour SVG is drawn in the panel's colour, as the icons are.
        if (asset.kind === 'svg' && asset.monochrome) {
          const text = await file.text();
          if (this.element.contains(tile) && !this.#resting)
            tile.replaceChildren(this.#images.image(svgDataUrl(text, color)));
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
    button.append(this.#images.image(src));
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
