// A press on a page name (#266): a tap or click selects the page; a drag moves it and selects
// nothing; a finger or a pen needs 10 px to start a drag, the mouse 3; a long press that opened
// the page menu, or a cancelled pointer, selects nothing.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument } from '../src';
import {
  bindLabel,
  DRAG_THRESHOLD,
  dragThreshold,
  TOUCH_DRAG_THRESHOLD,
} from '../src/ui/page-labels/gestures';
import { type FakeElement, fakeContainer } from './fake-dom';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(withMenu = false) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: { ...createEmptyDocument('P'), id: 'doc_label_gestures' },
  });
  const sheet = editor.addSheet({ name: 'Journal' });
  const label = (
    root as unknown as { ownerDocument: { createElement(tag: string): FakeElement } }
  ).ownerDocument.createElement('div');
  root.append(label);
  const select = vi.fn();
  const menu = vi.fn();
  const off = bindLabel(label as unknown as HTMLElement, sheet, editor, {
    select,
    rename: vi.fn(),
    ...(withMenu ? { menu } : {}),
  });
  const x = () => editor.getDocument().sheets.find((s) => s.id === sheet)?.x;
  return { label, select, menu, off, x };
}

const event = (type: string, extra: Record<string, unknown> = {}) => ({
  type,
  button: 0,
  isPrimary: true,
  pointerId: 1,
  pointerType: 'mouse',
  clientX: 0,
  clientY: 0,
  target: null,
  preventDefault() {},
  stopPropagation() {},
  ...extra,
});

describe('dragThreshold', () => {
  test('10 px for a finger or a pen, 3 px for the mouse', () => {
    expect(dragThreshold('touch')).toBe(TOUCH_DRAG_THRESHOLD);
    expect(dragThreshold('pen')).toBe(TOUCH_DRAG_THRESHOLD);
    expect(dragThreshold('mouse')).toBe(DRAG_THRESHOLD);
    expect(dragThreshold('')).toBe(DRAG_THRESHOLD);
  });
});

describe('a press on a page name', () => {
  test('selects nothing until it ends; a click selects the page', () => {
    const { label, select } = setup();
    label.dispatch(event('pointerdown'));
    expect(select).not.toHaveBeenCalled();
    label.dispatch(event('pointerup'));
    expect(select).toHaveBeenCalledTimes(1);
  });

  test('a drag moves the page and selects nothing', () => {
    const { label, select, x } = setup();
    const before = x() ?? 0;
    label.dispatch(event('pointerdown'));
    label.dispatch(event('pointermove', { clientX: 40 }));
    label.dispatch(event('pointerup', { clientX: 40 }));
    expect(x()).not.toBe(before);
    expect(select).not.toHaveBeenCalled();
  });

  test('a finger that wobbles under 10 px still taps', () => {
    const { label, select, x } = setup();
    const before = x();
    const touch = { pointerType: 'touch' };
    label.dispatch(event('pointerdown', touch));
    label.dispatch(event('pointermove', { ...touch, clientX: 6, clientY: 5 }));
    label.dispatch(event('pointerup', { ...touch, clientX: 6, clientY: 5 }));
    expect(x()).toBe(before);
    expect(select).toHaveBeenCalledTimes(1);
  });

  test('a finger past 10 px drags', () => {
    const { label, select, x } = setup();
    const before = x();
    const touch = { pointerType: 'touch' };
    label.dispatch(event('pointerdown', touch));
    label.dispatch(event('pointermove', { ...touch, clientX: 12 }));
    label.dispatch(event('pointerup', { ...touch, clientX: 12 }));
    expect(x()).not.toBe(before);
    expect(select).not.toHaveBeenCalled();
  });

  test('a cancelled pointer selects nothing', () => {
    const { label, select } = setup();
    label.dispatch(event('pointerdown'));
    label.dispatch(event('pointercancel'));
    expect(select).not.toHaveBeenCalled();
  });

  test('a long press opens the page menu, and lifting the finger selects nothing', () => {
    const { label, select, menu } = setup(true);
    const touch = { pointerType: 'touch' };
    label.dispatch(event('pointerdown', touch));
    vi.advanceTimersByTime(1000);
    expect(menu).toHaveBeenCalledTimes(1);
    label.dispatch(event('pointerup', touch));
    expect(select).not.toHaveBeenCalled();
  });
});
