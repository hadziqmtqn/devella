// The tool toolbar, top centre: builds the buttons from model.ts and keeps them in step with the
// editor's tool. It uses only the public editor API: `setTool`, `getTool`, `hasTool`, `focus`
// and the `toolchange` event. Tools this build does not have yet are shown disabled.
//
// A group button (Pen▾, Shape▾) shows its last tool. A mouse click picks that tool (and closes a
// menu the hover opened); the mouse reaches the group's other tools by resting on the button
// (hover.ts). Touch has no hover, so a tap opens and closes the menu of the group's tools. From
// the keyboard, Enter picks the tool, or opens the menu while it is on; Down or Up arrow opens the
// menu. Insert+ always opens its menu; a click on it while its menu is hover-opened keeps the
// menu open.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { GroupMemory, type GroupPress, groupClick } from './groups';
import { type HistoryButtons, historyButtons } from './history';
import { HoverMenus } from './hover';
import { icon } from './icons';
import { ToolMenu, type ToolMenuItem } from './menu';
import {
  type GroupSlot,
  groupTools,
  type InsertSlot,
  SLOTS,
  type Slot,
  type ToolSpec,
  withoutHistory,
} from './model';
import { isGrouped, type ToolbarSize, watchSize } from './responsive';
import { showToolSwatch } from './swatch';

/**
 * Puts the toolbar in `root` (the built-in UI's layer). `menu` hears when one of its menus opens
 * or closes (the bubble and the tool strip hide meanwhile). Returns a function that removes it.
 */
export function mountToolbar(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  menu?: (open: boolean) => void,
  options: ToolbarOptions = {},
): () => void {
  const toolbar = new Toolbar(root, editor, t, menu, options);
  return () => toolbar.destroy();
}

export interface ToolbarOptions {
  /** Shortcuts in tooltips are written the Mac way. */
  mac?: boolean;
  /** Undo and Redo at its end. Default true. */
  history?: boolean;
  /** Opens the sticker picker by the Insert button; without it, Stickers is disabled. */
  stickers?: (anchor: HTMLElement) => void;
  /** Opens or closes the Library panel; without it, Library is disabled. */
  library?: () => void;
}

// `setTool`'s overloads take each tool's own options; the toolbar passes none.
const pickTool = (editor: Editor, tool: string) => (editor.setTool as (tool: string) => void)(tool);

class Toolbar {
  readonly #root: HTMLElement;
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #bar: HTMLElement;
  readonly #memory = new GroupMemory(groupTools());
  readonly #tools: HTMLButtonElement[] = [];
  readonly #groups = new Map<string, { slot: GroupSlot; button: HTMLButtonElement }>();
  readonly #buttons: HTMLButtonElement[] = [];
  readonly #offs: (() => void)[] = [];
  #size: ToolbarSize = 'full';
  /** The open menu; `hover` while it was opened by resting the mouse and not clicked since. */
  #menu: { id: string; menu: ToolMenu; hover: boolean } | null = null;
  readonly #hover = new HoverMenus();
  #stop: HTMLButtonElement | null = null;
  readonly #menuOpen: (open: boolean) => void;
  readonly #options: ToolbarOptions;
  // The Insert button: the sticker picker opens by it.
  #insertButton: HTMLElement | null = null;
  #history: HistoryButtons | null = null;

  constructor(
    root: HTMLElement,
    editor: Editor,
    t: Translate,
    menu?: (open: boolean) => void,
    options: ToolbarOptions = {},
  ) {
    this.#root = root;
    this.#options = options;
    this.#menuOpen = menu ?? (() => {});
    this.#editor = editor;
    this.#t = t;
    const bar = root.ownerDocument.createElement('div');
    bar.className = 'devella-toolbar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', t('toolbar.label'));
    this.#bar = bar;
    const slots = options.history === false ? withoutHistory(SLOTS) : SLOTS;
    for (const slot of slots) bar.append(this.#slot(slot));
    root.append(bar);

    const onKey = (event: KeyboardEvent) => this.#key(event);
    bar.addEventListener('keydown', onKey as EventListener);
    this.#offs.push(() => bar.removeEventListener('keydown', onKey as EventListener));
    this.#offs.push(
      editor.on('toolchange', ({ tool }) => {
        this.#menu?.menu.close(false);
        this.#memory.use(tool);
        this.#refresh();
      }),
    );
    this.#memory.use(editor.getTool());
    // The pen and highlighter colours, and what undo and redo can do, change with what is drawn,
    // the theme, and the strip, bubble and panel (presses in the UI); none of these is per frame.
    const sync = () => this.#sync();
    const ui = () => queueMicrotask(sync);
    root.addEventListener('click', ui);
    root.addEventListener('change', ui);
    this.#offs.push(
      editor.on('draw', sync),
      editor.on('themechange', sync),
      // A text box or note just made shows its tool pressed while it is typed in.
      editor.on('activity', () => this.#refresh()),
      () => root.removeEventListener('click', ui),
      () => root.removeEventListener('change', ui),
    );
    this.#offs.push(watchSize(root, (size) => this.#resize(size)));
    this.#refresh();
  }

  destroy(): void {
    this.#hover.destroy();
    this.#menu?.menu.close(false);
    for (const off of this.#offs.splice(0)) off();
    this.#bar.remove();
  }

  #slot(slot: Slot): HTMLElement {
    const doc = this.#root.ownerDocument;
    if (slot === 'separator') {
      const sep = doc.createElement('span');
      sep.className = 'devella-toolbar-sep';
      sep.setAttribute('role', 'separator');
      sep.setAttribute('aria-orientation', 'vertical');
      return sep;
    }
    if (slot.kind === 'tool') {
      const button = this.#button(slot.id);
      this.#show(button, slot.tool);
      if (slot.folds) button.setAttribute('data-folds', '');
      button.addEventListener('click', (event: MouseEvent) => this.#pick(slot.tool, event));
      this.#tools.push(button);
      return button;
    }
    if (slot.kind === 'group') return this.#group(slot);
    if (slot.kind === 'history') {
      const mac = this.#options.mac === true;
      this.#history = historyButtons(doc, this.#editor, this.#t, mac, (id) => this.#button(id));
      const box = doc.createElement('span');
      box.className = 'devella-toolbar-history';
      box.append(...this.#history.buttons);
      return box;
    }
    return this.#insert(slot);
  }

  #sync(): void {
    this.#history?.update();
    for (const button of [...this.#tools, ...[...this.#groups.values()].map((g) => g.button)]) {
      showToolSwatch(this.#editor, button);
    }
  }

  #button(slot: string): HTMLButtonElement {
    const button = this.#root.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'devella-tool';
    button.setAttribute('data-slot', slot);
    button.setAttribute('tabindex', '-1');
    this.#buttons.push(button);
    return button;
  }

  // Puts tool `spec` on `button`: icon, name, tooltip, key, and whether this build has it.
  #show(button: HTMLButtonElement, spec: ToolSpec, extra?: Node): void {
    const t = this.#t;
    const label = t(spec.label);
    const ready = this.#editor.hasTool(spec.tool);
    const name = ready ? label : t('toolbar.soonLabel', { label });
    button.setAttribute('data-tool', spec.tool);
    button.setAttribute('aria-label', name);
    button.setAttribute('data-tip', name);
    if (spec.key) {
      button.setAttribute('data-key', spec.key);
      button.setAttribute('aria-keyshortcuts', spec.key);
    } else {
      button.removeAttribute('data-key');
      button.removeAttribute('aria-keyshortcuts');
    }
    if (ready) button.removeAttribute('aria-disabled');
    else button.setAttribute('aria-disabled', 'true');
    const svg = icon(this.#root.ownerDocument, spec.icon);
    if (extra) button.replaceChildren(svg, extra);
    else button.replaceChildren(svg);
  }

  #group(slot: GroupSlot): HTMLElement {
    const button = this.#button(slot.id);
    button.setAttribute('data-group', slot.id);
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    if (slot.grouped) button.setAttribute('data-grouped-only', '');
    if (SLOTS.some((s) => s !== 'separator' && s.kind === 'group' && s.replaces === slot.id)) {
      button.setAttribute('data-replaced', '');
    }
    // The kind of pointer that pressed the button last (a click event does not say everywhere).
    let pointer = 'mouse';
    button.addEventListener('pointerdown', (event: PointerEvent) => {
      pointer = event.pointerType;
    });
    button.addEventListener('click', (event: MouseEvent) => {
      const spec = this.#shown(slot);
      const keyboard = event.detail === 0;
      const press: GroupPress = keyboard ? { keyboard } : { keyboard, pointerType: pointer };
      const tool = {
        ready: this.#editor.hasTool(spec.tool),
        active: this.#editor.getTool() === spec.tool,
      };
      if (groupClick(press, tool) === 'pick') this.#pick(spec, event);
      else this.#toggle(slot.id, button, keyboard);
    });
    this.#groups.set(slot.id, { slot, button });
    this.#watchHover(slot.id, button);
    return button;
  }

  #insert(slot: InsertSlot): HTMLElement {
    const t = this.#t;
    const button = this.#button(slot.id);
    const label = t(slot.label);
    button.setAttribute('aria-label', label);
    button.setAttribute('data-tip', t('toolbar.insertTip'));
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.append(icon(this.#root.ownerDocument, 'insert'));
    this.#insertButton = button;
    button.addEventListener('click', (event: MouseEvent) => {
      if (this.#pin(slot.id)) return;
      this.#toggle(slot.id, button, event.detail === 0);
    });
    this.#watchHover(slot.id, button);
    return button;
  }

  #shown(slot: GroupSlot): ToolSpec {
    const tool = this.#memory.shown(slot.id);
    return slot.tools.find((spec) => spec.tool === tool) ?? (slot.tools[0] as ToolSpec);
  }

  #pick(spec: ToolSpec, event?: MouseEvent): void {
    this.#menu?.menu.close(false);
    if (!this.#editor.hasTool(spec.tool)) return;
    // Remembered even when it is the tool already on, so its group shows it.
    if (this.#memory.use(spec.tool).length > 0) this.#refresh();
    pickTool(this.#editor, spec.tool);
    // A click hands the keyboard back to the canvas; from the keyboard, focus stays here.
    if (!event || event.detail > 0) this.#editor.focus();
  }

  #toggle(id: string, anchor: HTMLButtonElement, fromKeyboard: boolean): void {
    const open = this.#menu;
    if (open) {
      open.menu.close(false);
      if (open.id === id) return;
    }
    this.#open(id, anchor, fromKeyboard);
  }

  // Opens menu `id` under `anchor`, closing any other. Returns it, or null if it has no items.
  #open(
    id: string,
    anchor: HTMLButtonElement,
    fromKeyboard: boolean,
    hover = false,
  ): ToolMenu | null {
    if (this.#menu && this.#menu.id !== id) this.#menu.menu.close(false);
    const items = this.#items(id);
    if (!items) return null;
    const group = this.#groups.get(id);
    const menu = new ToolMenu({
      anchor,
      edge: this.#bar,
      root: this.#root,
      label: this.#t(group?.slot.label ?? 'toolbar.insert'),
      items,
      layout: group ? 'row' : 'list',
      closed: () => {
        anchor.setAttribute('aria-expanded', 'false');
        if (this.#menu?.menu === menu) {
          this.#menu = null;
          this.#menuOpen(false);
        }
      },
    });
    anchor.setAttribute('aria-expanded', 'true');
    this.#menu = { id, menu, hover };
    this.#menuOpen(true);
    // The keyboard moves into the menu; a pointer leaves focus where it is.
    if (fromKeyboard) menu.focus();
    return menu;
  }

  // A click on the button of a menu the mouse opened keeps it open (it no longer closes when the
  // mouse leaves). True when that happened, so the click does nothing else.
  #pin(id: string): boolean {
    if (this.#menu?.id !== id || !this.#menu.hover) return false;
    this.#menu.hover = false;
    return true;
  }

  #watchHover(id: string, button: HTMLButtonElement): void {
    this.#hover.watch(button, {
      open: () => {
        if (this.#menu?.id === id) return null; // already open, by a click or the keyboard
        return this.#open(id, button, false, true)?.element ?? null;
      },
      close: () => {
        if (this.#menu?.id === id && this.#menu.hover) this.#menu.menu.close(false);
      },
      isHoverOpen: () => this.#menu?.id === id && this.#menu.hover && this.#menu.menu.isOpen,
    });
  }

  #items(id: string): ToolMenuItem[] | null {
    const t = this.#t;
    const editor = this.#editor;
    const soon = t('toolbar.soon');
    const group = this.#groups.get(id);
    if (group) {
      const shown = this.#shown(group.slot).tool;
      return group.slot.tools.map((spec) => ({
        id: spec.tool,
        label: t(spec.label),
        icon: spec.icon,
        key: spec.key,
        checked: spec.tool === shown,
        disabled: !editor.hasTool(spec.tool),
        note: soon,
        run: () => this.#pick(spec),
      }));
    }
    const slot = SLOTS.find((s): s is InsertSlot => s !== 'separator' && s.kind === 'insert');
    if (!slot || slot.id !== id) return null;
    // Image opens the file picker, Stickers the sticker picker and Library its panel: they are
    // inserted, not drawn with a tool.
    const { stickers, library } = this.#options;
    const ready = (id: string) =>
      id === 'image'
        ? editor.canInsertImages()
        : id === 'sticker'
          ? stickers !== undefined
          : id === 'library'
            ? library !== undefined
            : editor.hasTool(id);
    return slot.items.map((item) => ({
      id: item.id,
      label: t(item.label),
      icon: item.icon,
      key: item.key,
      disabled: !ready(item.id),
      note: soon,
      run: () => {
        if (!ready(item.id)) return;
        if (item.id === 'sticker') {
          if (this.#insertButton) stickers?.(this.#insertButton);
          return;
        }
        if (item.id === 'library') {
          library?.();
          return;
        }
        if (item.id === 'image') editor.pickImages();
        else pickTool(editor, item.id);
        editor.focus();
      },
    }));
  }

  #resize(size: ToolbarSize): void {
    this.#size = size;
    this.#bar.setAttribute('data-size', size);
    if (isGrouped(size)) this.#bar.setAttribute('data-grouped', '');
    else this.#bar.removeAttribute('data-grouped');
    this.#menu?.menu.close(false);
    this.#rove();
  }

  // Which buttons are pressed and the icons group buttons show.
  #refresh(): void {
    const tool = this.#editor.getActivity().placing ?? this.#editor.getTool();
    for (const button of this.#tools) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-tool') === tool));
    }
    for (const { slot, button } of this.#groups.values()) {
      const spec = this.#shown(slot);
      if (button.getAttribute('data-tool') !== spec.tool) {
        const caret = this.#root.ownerDocument.createElement('span');
        caret.className = 'devella-tool-caret';
        this.#show(button, spec, caret);
      }
      button.setAttribute('aria-pressed', String(slot.tools.some((s) => s.tool === tool)));
    }
    this.#sync();
    this.#rove();
  }

  // One tab stop for the whole toolbar (the ARIA toolbar pattern): the button last moved to
  // with the arrows, else the pressed one. Arrows, Home and End move between buttons.
  #rove(to?: HTMLButtonElement): void {
    const shown = this.#shownButtons();
    if (to) this.#stop = to;
    if (!this.#stop || !shown.includes(this.#stop)) {
      this.#stop = shown.find((b) => b.getAttribute('aria-pressed') === 'true') ?? shown[0] ?? null;
    }
    for (const button of this.#buttons) {
      button.setAttribute('tabindex', button === this.#stop ? '0' : '-1');
    }
  }

  // The buttons shown at this size, left to right.
  #shownButtons(): HTMLButtonElement[] {
    const grouped = isGrouped(this.#size);
    return this.#buttons.filter((button) =>
      grouped
        ? !button.hasAttribute('data-folds') && !button.hasAttribute('data-replaced')
        : !button.hasAttribute('data-grouped-only'),
    );
  }

  #key(event: KeyboardEvent): void {
    const target = event.target as HTMLButtonElement | null;
    if (!target || !this.#buttons.includes(target)) return;
    const { key } = event;
    if (key === 'Enter' || key === ' ') {
      event.stopPropagation(); // the button's own click, not the editor's Enter
      return;
    }
    if ((key === 'ArrowDown' || key === 'ArrowUp') && target.hasAttribute('aria-haspopup')) {
      event.preventDefault();
      event.stopPropagation();
      const group = this.#groups.get(target.getAttribute('data-slot') ?? '');
      if (!this.#menu || this.#menu.id !== target.getAttribute('data-slot')) {
        this.#toggle(group ? group.slot.id : 'insert', target, true);
      }
      return;
    }
    const buttons = this.#shownButtons();
    const at = buttons.indexOf(target);
    let next = -1;
    if (key === 'ArrowRight') next = (at + 1) % buttons.length;
    else if (key === 'ArrowLeft') next = (at - 1 + buttons.length) % buttons.length;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = buttons.length - 1;
    const button = buttons[next];
    if (!button) return;
    event.preventDefault();
    event.stopPropagation(); // not a nudge of the selection
    this.#rove(button);
    button.focus();
    button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
}
