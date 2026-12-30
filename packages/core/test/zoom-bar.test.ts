// The zoom bar (#170): zoom out / in around the middle, 100%, Show all, the zoom keys, the Canvas
// background popover, and the bar tucked into the left edge (#281).

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument, type UiOptions } from '../src';
import { viewAction } from '../src/shortcuts/view';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const classOf = (el: FakeElement) => (el as unknown as { className?: string }).className ?? '';
const click = (el: FakeElement | undefined) =>
  el?.dispatch({ type: 'click', detail: 1, preventDefault() {} });

function mount(ui?: UiOptions) {
  const { container, root } = fakeContainer();
  const win = Object.assign(new FakeEventTarget(), {
    clearTimeout,
    setTimeout,
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  if (ui) root.ownerDocument.defaultView = win;
  const editor = createEditor(container, {
    ...(ui ? { ui } : {}),
    document: { ...createEmptyDocument('Z'), id: 'doc_zoom', elements: [rect('a', 0, 0)] },
  });
  const find = (attr: string, value: string) =>
    root.descendants().find((el) => el.getAttribute(attr) === value);
  return { editor, root, find, win };
}

const key = (key: string, code: string, mod = true) => ({
  key,
  code,
  ctrlKey: mod,
  metaKey: false,
  shiftKey: key === '+',
  altKey: false,
});

describe('the zoom bar', () => {
  test('its buttons, in the prototype order, with the reading button before the divider', () => {
    const { root } = mount();
    const bar = root.descendants().find((el) => classOf(el) === 'devella-zoom');
    expect(bar?.children.map((el) => el.getAttribute('data-zoom-action') ?? classOf(el))).toEqual([
      'out',
      'reset',
      'in',
      'fit',
      'devella-read-open',
      'devella-zoom-sep',
      'background',
    ]);
  });

  test('− and + step the zoom by 1.2; the % goes back to 100%', () => {
    const { editor, find } = mount();
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
    click(find('data-zoom-action', 'in'));
    expect(editor.getViewport().zoom).toBeCloseTo(1.2);
    click(find('data-zoom-action', 'out'));
    click(find('data-zoom-action', 'out'));
    expect(editor.getViewport().zoom).toBeCloseTo(1 / 1.2);
    click(find('data-zoom-action', 'reset'));
    expect(editor.getViewport().zoom).toBe(1);
    editor.zoomTo(9);
    expect(editor.getViewport().zoom).toBe(4);
  });

  test('Canvas background: the current choices are marked, a choice applies', () => {
    const { editor, root, find } = mount();
    const button = find('data-zoom-action', 'background');
    click(button);
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    const pop = root.descendants().find((el) => classOf(el) === 'devella-bg');
    const tile = (name: string) =>
      pop
        ?.descendants()
        .find(
          (el) => classOf(el) === 'devella-bg-tile' && el.getAttribute('data-template') === name,
        );
    const current = editor.getDocument().canvas.template;
    expect(tile(current)?.getAttribute('aria-pressed')).toBe('true');
    click(tile('dot'));
    expect(editor.getDocument().canvas.template).toBe('dot');
    click(pop?.descendants().find((el) => el.getAttribute('data-color') === '#2a2738'));
    expect(editor.getDocument().canvas.color).toBe('#2a2738');
    click(pop?.descendants().find((el) => el.getAttribute('data-auto') === ''));
    expect(editor.getDocument().canvas.color).toBeNull();
  });

  test('Canvas background: a change moves the marks and keeps the buttons, focus and all', () => {
    const { editor, root, find } = mount();
    click(find('data-zoom-action', 'background'));
    const pop = root.descendants().find((el) => classOf(el) === 'devella-bg');
    const buttons = () => pop?.descendants().filter((el) => el.tagName === 'button') ?? [];
    const before = buttons();
    const marked = () =>
      buttons()
        .filter((el) => el.getAttribute('aria-pressed') === 'true')
        .map((el) => el.getAttribute('aria-label'));
    const tiles = pop?.descendants().find((el) => classOf(el) === 'devella-bg-tiles');
    const fill = tiles?.style['--bg'];
    let changes = 0;
    editor.on('change', () => {
      changes += 1;
    });

    editor.setCanvas({ template: 'grid', color: '#2A2738' });
    vi.runAllTimers();
    expect(changes).toBe(1);
    expect(marked()).toEqual(['Grid', 'Dark']);
    expect(tiles?.style['--bg']).toBe('#2A2738');
    editor.undo();
    vi.runAllTimers();
    expect(changes).toBe(2);
    expect(marked()).not.toContain('Dark');
    expect(tiles?.style['--bg']).toBe(fill);
    expect(before.length).toBeGreaterThan(0);
    expect(buttons().every((el, i) => el === before[i])).toBe(true);
  });
});

describe('the zoom bar tucked into the left edge', () => {
  function collapsed() {
    const mounted = mount({ zoom: 'collapsed' });
    const part = (name: string) =>
      mounted.root.descendants().find((el) => classOf(el) === name) as FakeElement;
    const [bar, tab] = [part('devella-zoom'), part('devella-zoom-tab')];
    const press = (...path: FakeElement[]) =>
      mounted.win.dispatch({ type: 'pointerdown', composedPath: () => path });
    const isOpen = () => {
      const open = !bar.hasAttribute('data-collapsed');
      expect(tab.getAttribute('aria-expanded')).toBe(String(open));
      return open;
    };
    return { ...mounted, part, bar, tab, press, isOpen };
  }

  test('only when asked for: otherwise there is no tab', () => {
    for (const ui of [{}, { zoom: true }, { zoom: false }]) {
      const { root } = mount(ui);
      expect(root.descendants().some((el) => classOf(el) === 'devella-zoom-tab')).toBe(false);
      expect(root.find('data-collapsed')).toEqual([]);
    }
  });

  test('the tab opens the bar and tucks it away; it comes before the bar for the Tab key', () => {
    const { bar, tab, isOpen } = collapsed();
    const siblings = bar.parentNode?.children ?? [];
    expect(siblings.indexOf(bar) - siblings.indexOf(tab)).toBe(1);
    expect(tab.getAttribute('aria-label')).toBe('Zoom controls');
    expect(isOpen()).toBe(false);
    click(tab);
    expect(isOpen()).toBe(true);
    click(tab);
    expect(isOpen()).toBe(false);
  });

  test('a press outside tucks it away; one in the bar or in Canvas background does not', () => {
    const { root, bar, tab, part, find, press, isOpen } = collapsed();
    click(tab);
    press(find('data-zoom-action', 'in') as FakeElement, bar, root);
    press(tab, root);
    click(find('data-zoom-action', 'background'));
    press(part('devella-bg'), root);
    expect(isOpen()).toBe(true);
    press(root);
    expect(isOpen()).toBe(false);
    expect((part('devella-bg') as unknown as { hidden: boolean }).hidden).toBe(true);
  });

  test('Canvas background goes with it when the tab closes it, as Enter on the tab does', () => {
    const { win, tab, part, find, isOpen } = collapsed();
    const background = part('devella-bg') as unknown as { hidden: boolean };
    const listening = () => win.listeners.get('pointerdown')?.size ?? 0;
    const before = listening();
    click(tab);
    click(find('data-zoom-action', 'background'));
    expect(background.hidden).toBe(false);
    expect(listening()).toBeGreaterThan(before);
    click(tab);
    expect(isOpen()).toBe(false);
    expect(background.hidden).toBe(true);
    expect(listening()).toBe(before);
  });

  test('Esc in the bar tucks it away, and only then keeps the key', () => {
    const { bar, tab, isOpen } = collapsed();
    const esc = (el: FakeElement, name = 'Escape') => {
      const event = {
        type: 'keydown',
        key: name,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      };
      el.dispatch(event);
      return event.stopPropagation.mock.calls.length > 0;
    };
    expect(esc(tab)).toBe(false);
    click(tab);
    expect(esc(bar, 'Enter')).toBe(false);
    expect(isOpen()).toBe(true);
    expect(esc(bar)).toBe(true);
    expect(isOpen()).toBe(false);
  });

  test('the bar still works, and nothing is left listening after destroy', () => {
    const { editor, root, win, tab, find } = collapsed();
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
    click(tab);
    click(find('data-zoom-action', 'in'));
    expect(editor.getViewport().zoom).toBeCloseTo(1.2);
    expect(win.listeners.get('pointerdown')?.size).toBeGreaterThan(0);
    editor.destroy();
    expect(win.listeners.get('pointerdown')?.size ?? 0).toBe(0);
    expect(root.descendants().some((el) => classOf(el) === 'devella-zoom-tab')).toBe(false);
  });
});

describe('the zoom keys', () => {
  test('Ctrl/Cmd + − / + / = / 0, by key or code; nothing without Ctrl/Cmd or with Alt', () => {
    expect(viewAction(key('+', 'Equal'))).toBe('zoomIn');
    expect(viewAction(key('=', 'Equal'))).toBe('zoomIn');
    expect(viewAction(key('-', 'Minus'))).toBe('zoomOut');
    expect(viewAction(key('ß', 'Minus'))).toBe('zoomOut');
    expect(viewAction(key('0', 'Numpad0'))).toBe('zoomReset');
    expect(viewAction(key('-', 'Minus', false))).toBeUndefined();
    expect(viewAction({ ...key('-', 'Minus'), altKey: true })).toBeUndefined();
  });

  test('they zoom the editor', () => {
    const { editor, root } = mount();
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
    root.dispatch({
      ...key('=', 'Equal'),
      type: 'keydown',
      preventDefault() {},
      isComposing: false,
    });
    expect(editor.getViewport().zoom).toBeCloseTo(1.2);
    root.dispatch({
      ...key('0', 'Digit0'),
      type: 'keydown',
      preventDefault() {},
      isComposing: false,
    });
    expect(editor.getViewport().zoom).toBe(1);
  });
});
