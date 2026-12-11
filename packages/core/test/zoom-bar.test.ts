// The zoom bar (#170): zoom out / in around the middle, 100%, Show all, the zoom keys, and the
// Canvas background popover.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument } from '../src';
import { viewAction } from '../src/shortcuts/view';
import { type FakeElement, fakeContainer } from './fake-dom';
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

function mount() {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: { ...createEmptyDocument('Z'), id: 'doc_zoom', elements: [rect('a', 0, 0)] },
  });
  const find = (attr: string, value: string) =>
    root.descendants().find((el) => el.getAttribute(attr) === value);
  return { editor, root, find };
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
