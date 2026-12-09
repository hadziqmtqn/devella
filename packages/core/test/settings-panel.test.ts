import { describe, expect, test } from 'vitest';
import { createEditor, createTranslator, type Document, type Element, type Sheet } from '../src';
import { NAV_SHORTCUTS, navAction } from '../src/shortcuts/navigation';
import { PanelState, PIN_KEY, type PinStorage } from '../src/ui/settings-panel/state';
import { panelShown, panelTarget, targetTitle } from '../src/ui/settings-panel/target';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, rect, textBox } from './fixtures';

const t = createTranslator();

const page: Sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return {
    schemaVersion: 2,
    id: 'doc_panel',
    title: 'Panel',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

function memory(): PinStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('panel state', () => {
  test('⋯ opens it; with nothing to show it closes', () => {
    const state = new PanelState(null);
    expect(state.open).toBe(false);
    state.request();
    expect(state.open).toBe(true);
    state.nothingToShow();
    expect(state.open).toBe(false);
  });

  test('the pin is kept in storage and read back', () => {
    const storage = memory();
    const state = new PanelState(storage);
    expect(state.pinned).toBe(false);
    state.setPinned(true);
    expect(storage.data.get(PIN_KEY)).toBe('1');
    expect(state.open).toBe(true);
    expect(new PanelState(storage).pinned).toBe(true);
    state.setPinned(false);
    expect(storage.data.get(PIN_KEY)).toBe('0');
    // Unpinning leaves it open until there is nothing to show.
    expect(state.open).toBe(true);
    expect(new PanelState(storage).pinned).toBe(false);
  });

  test('close unpins, as the prototype', () => {
    const storage = memory();
    const state = new PanelState(storage);
    state.setPinned(true);
    state.close();
    expect(state.pinned).toBe(false);
    expect(state.open).toBe(false);
    expect(storage.data.get(PIN_KEY)).toBe('0');
  });

  test('works without storage, or with storage that throws', () => {
    const broken: PinStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const state = new PanelState(broken);
    expect(state.pinned).toBe(false);
    state.setPinned(true);
    expect(state.pinned).toBe(true);
    const none = new PanelState(null);
    none.setPinned(true);
    expect(none.pinned).toBe(true);
  });

  test('a page or the canvas is shown until left; listeners hear every change', () => {
    const state = new PanelState(null);
    let heard = 0;
    state.on(() => heard++);
    state.show({ kind: 'page', sheet: 'p1' });
    expect(state.place).toEqual({ kind: 'page', sheet: 'p1' });
    state.leavePlace();
    expect(state.place).toBeNull();
    state.leavePlace(); // nothing to leave: no change
    expect(heard).toBe(2);
  });
});

describe('panel target', () => {
  const doc = docWith([rect('a', 0, 0)], [page]);
  const input = { doc, selection: [] as string[], tool: 'select', place: null, pinned: false };

  test('a page or the canvas first, then the selection, then a drawing tool', () => {
    expect(panelTarget(input)).toBeNull();
    expect(panelTarget({ ...input, tool: 'ellipse' })).toEqual({ kind: 'tool', tool: 'ellipse' });
    expect(panelTarget({ ...input, tool: 'ellipse', selection: ['a'] })?.kind).toBe('selection');
    expect(
      panelTarget({ ...input, selection: ['a'], place: { kind: 'page', sheet: 'p1' } })?.kind,
    ).toBe('page');
    expect(panelTarget({ ...input, place: { kind: 'canvas' } })).toEqual({ kind: 'canvas' });
    // A page that is gone gives way.
    expect(panelTarget({ ...input, place: { kind: 'page', sheet: 'gone' } })).toBeNull();
  });

  test('pinned with nothing else, the canvas', () => {
    expect(panelTarget({ ...input, pinned: true })).toEqual({ kind: 'canvas' });
  });

  test('shown when asked for or pinned; a page or the canvas always', () => {
    const sel = panelTarget({ ...input, selection: ['a'] });
    expect(panelShown(sel, { open: false, pinned: false })).toBe(false);
    expect(panelShown(sel, { open: true, pinned: false })).toBe(true);
    expect(panelShown(sel, { open: false, pinned: true })).toBe(true);
    expect(panelShown({ kind: 'canvas' }, { open: false, pinned: false })).toBe(true);
    expect(panelShown(null, { open: true, pinned: true })).toBe(false);
  });

  test('titles: the prototype’s names of kinds and tools', () => {
    const els = [
      textBox('t', 0, 0, 'x'),
      rect('r', 0, 0),
      { ...line('l', 0, 0, 90, 0), shape: 'arrow' as const },
    ];
    const d = docWith(els, [page]);
    const title = (selection: string[]) => {
      const target = panelTarget({ ...input, doc: d, selection });
      if (!target) throw new Error('no target');
      return targetTitle(t, target);
    };
    expect(title(['r'])).toBe('Shape');
    expect(title(['l'])).toBe('Line');
    expect(title(['t'])).toBe('Text');
    expect(title(['t', 'r'])).toBe('2 elements selected');
    expect(targetTitle(t, { kind: 'canvas' })).toBe('Canvas');
    expect(targetTitle(t, { kind: 'tool', tool: 'ellipse' })).toBe('New ellipse');
    expect(targetTitle(t, { kind: 'tool', tool: 'text' })).toBe('New text');
    expect(targetTitle(t, { kind: 'tool', tool: 'pen' })).toBe('Pen');
    expect(targetTitle(t, { kind: 'page', sheet: page })).toBe('Page 1');
  });
});

describe('mounted', () => {
  const panelIn = (root: FakeElement) =>
    root.descendants().find((el) => el.getAttribute('aria-label') === 'Settings') as
      | (FakeElement & { hidden: boolean })
      | undefined;

  test('⋯ opens it for the selection; clearing the selection closes it', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith([rect('r', 0, 0)]) });
    const panel = panelIn(root);
    expect(panel?.hidden).toBe(true);
    editor.setSelection(['r']);
    expect(panel?.hidden).toBe(true);
    root.dispatch({ type: 'devella-settings', detail: { from: 'bubble' } });
    expect(panel?.hidden).toBe(false);
    expect(panel?.find('data-row', 'edges')).toHaveLength(1);
    editor.setSelection([]);
    expect(panel?.hidden).toBe(true);
    editor.setSelection(['r']);
    expect(panel?.hidden).toBe(true);
  });

  test('Page settings shows the page directly; a selection replaces it', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith([rect('r', 0, 0)], [page]) });
    const panel = panelIn(root);
    root.dispatch({ type: 'devella-settings', detail: { from: 'page', sheet: 'p1' } });
    expect(panel?.hidden).toBe(false);
    expect(panel?.find('data-row', 'paper-template')).toHaveLength(1);
    editor.setSelection(['r']);
    // Not asked for with ⋯: the selection doesn't keep it open.
    expect(panel?.hidden).toBe(true);
  });

  test('Ctrl/Cmd + \\ is the settings key', () => {
    expect(NAV_SHORTCUTS.settings).toEqual({ key: '\\', mod: true });
    const key = (k: string, ctrl: boolean, meta = false) =>
      ({ key: k, ctrlKey: ctrl, metaKey: meta, shiftKey: false, altKey: false }) as KeyboardEvent;
    expect(navAction(key('\\', true))).toBe('settings');
    expect(navAction(key('\\', false, true))).toBe('settings');
    expect(navAction(key('\\', false))).toBeUndefined();
  });

  test('can be turned off', () => {
    const { container, root } = fakeContainer();
    createEditor(container, { document: docWith([]), ui: { settings: false } });
    expect(panelIn(root)).toBeUndefined();
  });
});
