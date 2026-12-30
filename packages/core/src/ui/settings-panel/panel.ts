// The settings panel wired to the editor (spec, Antarmuka editor, "Panel gaya"). It opens from
// ⋯ (the `devella-settings` event, ui/state.ts) or Ctrl/Cmd + \, and shows a page or the canvas
// directly when the context menu asks. It follows the selection, closes when nothing is left to
// show, and pinned it stays for every selection. It sits at the editor's right, fixed, so a pan
// costs it nothing: it is drawn again only when the document, the selection or the tool changed.
// Only the public editor API is used.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { navAction } from '../../shortcuts/navigation';
import { applyBefore } from '../controls/typing';
import { hasFocus } from '../focus';
import type { UiLayout } from '../layout';
import { SETTINGS_EVENT, type SettingsRequest } from '../state';
import type { PreferenceStorage } from '../storage';
import { chooseTheme } from '../theme';
import { PaletteMemory } from './palette/memory';
import { panelSections } from './sections';
import { PanelState } from './state';
import { panelShown, panelTarget, targetTitle } from './target';
import { PanelView } from './view';

export interface PanelHost {
  readonly editor: Editor;
  readonly t: Translate;
  readonly layout: UiLayout;
  /** Shortcuts in tooltips are written the Mac way. */
  readonly mac?: boolean;
  /** Link: opens the link box of the bubble over the selection. */
  readonly openLink?: () => void;
  /** Shows a short message ("Saved to favorites"). */
  readonly notify?: (text: string) => void;
  /** The page the panel shows (a page name was pressed, or Page settings), or null for none. */
  readonly onPage?: (sheet: string | null) => void;
}

/** Presses there leave a page or the canvas shown: the panel, the context menu, a rename field. */
const KEEP = [
  'devella-settings',
  'devella-ctx',
  'devella-rename',
  'devella-page-label',
  'devella-page-label-field',
];

export class SettingsPanel {
  readonly state: PanelState;
  readonly #host: PanelHost;
  readonly #view: PanelView;
  readonly #storage: PreferenceStorage | null;
  readonly #palette: PaletteMemory;
  readonly #offs: (() => void)[] = [];
  /** What the panel was drawn for; null forces a redraw. */
  #drawn: unknown[] | null = null;
  /** The document the panel last looked at. */
  #doc: unknown = null;

  constructor(
    root: HTMLElement,
    container: HTMLElement,
    host: PanelHost,
    storage: PreferenceStorage | null,
  ) {
    this.#host = host;
    const { editor, t } = host;
    this.#storage = storage;
    this.#palette = new PaletteMemory(storage);
    this.state = new PanelState(storage);
    let page: string | null = null;
    this.#offs.push(
      this.state.on(() => {
        const place = this.state.place;
        const next = place?.kind === 'page' ? place.sheet : null;
        if (next === page) return;
        page = next;
        host.onPage?.(next);
      }),
    );
    this.#view = new PanelView(root.ownerDocument, {
      labels: {
        label: t('panel.label'),
        pin: t('panel.pin'),
        unpin: t('panel.unpin'),
        close: t('panel.close'),
      },
      pin: (pinned) => this.state.setPinned(pinned),
      close: () => this.close(),
      escape: () => {
        this.state.leavePlace();
        editor.focus();
      },
      focusLost: () => editor.focus(),
    });
    root.append(this.#view.element);

    const onRequest = (event: Event) =>
      this.request((event as CustomEvent<SettingsRequest>).detail);
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || navAction(event) !== 'settings') return;
      event.preventDefault();
      event.stopPropagation();
      this.toggle();
    };
    const onPress = (event: PointerEvent) => {
      if (!this.state.place) return;
      const path = event.composedPath?.() ?? [];
      if (path.some((node) => KEEP.some((c) => (node as Element).classList?.contains(c)))) return;
      this.state.leavePlace();
    };
    const onClick = (event: Event) => applyBefore(event, this.#view.element);
    container.addEventListener(SETTINGS_EVENT, onRequest);
    // Capture: the key works while typing in a block too, as the prototype's.
    container.addEventListener('keydown', onKey as EventListener, true);
    container.addEventListener('pointerdown', onPress as EventListener, true);
    container.addEventListener('click', onClick, true);
    const update = () => this.update();
    const leave = () => {
      this.state.leavePlace();
      this.update();
    };
    this.#offs.push(
      () => container.removeEventListener(SETTINGS_EVENT, onRequest),
      () => container.removeEventListener('keydown', onKey as EventListener, true),
      () => container.removeEventListener('pointerdown', onPress as EventListener, true),
      () => container.removeEventListener('click', onClick, true),
      editor.on('selectionchange', leave),
      editor.on('toolchange', leave),
      editor.on('themechange', update),
      // Delete row and Delete column follow the table's active cell.
      editor.on('tablecellchange', () => {
        this.#drawn = null;
        update();
      }),
      // A frame drawn for a pan leaves the document as it was: nothing to do.
      editor.on('draw', () => {
        if (editor.getDocument() !== this.#doc) update();
      }),
      this.state.on(update),
    );
    this.update();
  }

  get element(): HTMLElement {
    return this.#view.element;
  }

  /** ⋯, or the context menu's Page settings and Canvas settings. */
  request(detail: SettingsRequest | null | undefined): void {
    if (detail?.from === 'page' && detail.sheet)
      this.state.show({ kind: 'page', sheet: detail.sheet });
    else if (detail?.from === 'canvas') this.state.show({ kind: 'canvas' });
    else this.state.request();
  }

  /** Ctrl/Cmd + \: closes the panel when it shows; else opens it, for the canvas when nothing else. */
  toggle(): void {
    if (!this.element.hidden) {
      this.close();
      return;
    }
    if (this.#target()) this.state.request();
    else this.state.show({ kind: 'canvas' });
  }

  close(): void {
    this.state.close();
    this.#host.editor.focus();
  }

  update(): void {
    const { editor, t } = this.#host;
    this.#doc = editor.getDocument();
    const target = this.#target();
    if (!target) this.state.nothingToShow();
    const el = this.#view.element;
    if (!panelShown(target, this.state) || !target) {
      if (!el.hidden) {
        // Such as Delete in the panel: the keys go on in the canvas, Ctrl/Cmd + Z first of all.
        const focused = hasFocus(el);
        el.hidden = true;
        if (focused) editor.focus();
      }
      this.#drawn = null;
      return;
    }
    const key = [
      this.#doc,
      target.kind,
      target.kind === 'selection' ? target.ids.join(' ') : '',
      editor.getTool(),
      target.kind === 'page' ? target.sheet.id : '',
      this.state.pinned,
      editor.getTheme(),
      // Background swatches show dark tones on a dark desk, so the system's mode counts too.
      editor.getResolvedTheme(),
    ];
    const same = this.#drawn?.length === key.length && key.every((k, i) => k === this.#drawn?.[i]);
    el.hidden = false;
    if (same) return;
    this.#drawn = key;
    const sections = panelSections(
      {
        editor,
        t,
        mac: this.#host.mac === true,
        ...(this.#host.openLink ? { openLink: this.#host.openLink } : {}),
        chooseTheme: (theme) => chooseTheme(editor, this.#storage, theme),
        changed: () => {
          this.#drawn = null;
          this.update();
        },
        memory: this.#palette,
        notify: (text) => this.#host.notify?.(text),
      },
      target,
    );
    // What the panel is about: a new one starts at the top, the same one keeps its scroll.
    const subject = [target.kind, key[2], key[3], key[4]].join('|');
    this.#view.render(targetTitle(t, target), this.state.pinned, sections, subject);
  }

  destroy(): void {
    for (const off of this.#offs.splice(0)) off();
    this.state.clear();
    this.#view.element.remove();
  }

  #target() {
    const { editor } = this.#host;
    return panelTarget({
      doc: editor.getDocument(),
      selection: editor.getSelection(),
      tool: editor.getTool(),
      place: this.state.place,
      pinned: this.state.pinned,
    });
  }
}
