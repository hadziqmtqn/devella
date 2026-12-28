// The room the built-in UI keeps clear at the editor's edges (#265): the option, and the math that
// places the parts put down by script. What CSS places is covered by e2e/ui-insets.spec.ts.

import { describe, expect, test } from 'vitest';
import { createEditor } from '../src';
import { insetCss, mountInsetProbe, resolveInsets } from '../src/insets';
import { edgesOf } from '../src/ui/bounds';
import { keepAnchor } from '../src/ui/bubble/anchor';
import { placeBubble, placeSub } from '../src/ui/bubble/place';
import { barLift } from '../src/ui/clearance';
import { keepClear, placeMenu, placeSubmenu } from '../src/ui/context-menu/placement';
import { watermarkPlace } from '../src/watermark';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';

const insets = { top: 20, right: 30, bottom: 60, left: 40 };
const host = { width: 1000, height: 700, insets };

describe('the option', () => {
  test('edges left out are 0, safe areas are on; what is not a positive number is 0', () => {
    const none = { top: 0, right: 0, bottom: 0, left: 0, safeArea: true };
    expect(resolveInsets(undefined)).toEqual(none);
    expect(resolveInsets({ bottom: 56 })).toEqual({ ...none, bottom: 56 });
    expect(resolveInsets({ top: -5, left: Number.NaN, bottom: Number.POSITIVE_INFINITY })).toEqual(
      none,
    );
    expect(resolveInsets({ top: '1px; color: red' as unknown as number }).top).toBe(0);
    expect(resolveInsets({ safeArea: false }).safeArea).toBe(false);
  });

  test('the safe area is added to the inset unless turned off', () => {
    expect(insetCss(resolveInsets({ bottom: 56 }), 'bottom')).toBe(
      'calc(56px + env(safe-area-inset-bottom, 0px))',
    );
    expect(insetCss(resolveInsets({ bottom: 56, safeArea: false }), 'bottom')).toBe('56px');
  });

  test('setUiInsets replaces the insets on the UI and the watermark', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { ui: { insets: { bottom: 56, safeArea: false } } });
    const ui = root
      .descendants()
      .find((el) => (el as unknown as { className?: string }).className === 'devella-ui');
    const mark = () =>
      root
        .find('data-devella-watermark')[0]
        ?.shadow?.children.map((el) => el.textContent)
        .join('');
    expect(ui?.style['--dv-inset-bottom']).toBe('56px');
    expect(mark()).toContain('16px + 56px');

    editor.setUiInsets({ top: 24, safeArea: false });
    expect(editor.getUiInsets()).toEqual({
      top: 24,
      right: 0,
      bottom: 0,
      left: 0,
      safeArea: false,
    });
    expect(ui?.style['--dv-inset-top']).toBe('24px');
    expect(ui?.style['--dv-inset-bottom']).toBe('0px');
    expect(mark()).not.toContain('56px');
    editor.destroy();
  });

  test('without the built-in UI the watermark still moves in', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { toolbar: false, ui: { insets: { bottom: 56 } } });
    const styles = root
      .find('data-devella-watermark')[0]
      ?.shadow?.children.map((el) => el.textContent)
      .join('');
    expect(styles).toContain('16px + calc(56px + env(safe-area-inset-bottom, 0px))');
    editor.setUiInsets({});
    editor.destroy();
  });

  // The browser works the padding out, safe areas counted (e2e/reading-insets.spec.ts).
  test('the probe takes the insets as padding, is read in px, and goes away', () => {
    const { container, root } = fakeContainer();
    const observed: unknown[] = [];
    let resized = () => {};
    root.ownerDocument.defaultView = Object.assign(new FakeEventTarget(), {
      getComputedStyle: () => ({ paddingTop: '0px', paddingRight: '3.5px', paddingBottom: '94px' }),
      ResizeObserver: class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = (el: unknown) => observed.push(el);
        disconnect = () => observed.splice(0);
      },
    });
    let changes = 0;
    const insets = resolveInsets({ bottom: 60 });
    const probe = mountInsetProbe(container, insets, () => {
      changes += 1;
    });
    const element = root.find('data-devella-insets')[0] as FakeElement;
    expect(element.style['padding-bottom']).toBe('calc(60px + env(safe-area-inset-bottom, 0px))');
    expect(element.style.visibility).toBe('hidden');
    expect(probe.read()).toEqual({ top: 0, right: 3.5, bottom: 94, left: 0 });
    probe.set(resolveInsets({ left: 8, safeArea: false }));
    expect(element.style['padding-bottom']).toBe('0px');
    expect(element.style['padding-left']).toBe('8px');
    // Beside the room between the insets, what the left and top ones take: a swap changes that.
    const corner = element.children[0] as FakeElement;
    expect(corner.style).toMatchObject({ width: '8px', height: '0px' });
    expect(observed).toEqual([element, corner]);
    resized();
    expect(changes).toBe(1);
    probe.destroy();
    expect(observed).toEqual([]);
    expect(root.children).toEqual([]);
  });

  test('the watermark is never pushed past the far edge', () => {
    expect(watermarkPlace(resolveInsets({ bottom: 1e6, safeArea: false }))).toContain(
      'min(calc(16px + 1000000px), max(16px, calc(100% - 40px)))',
    );
  });
});

describe('placing by script', () => {
  test('edgesOf: the room between the insets; the whole editor without them', () => {
    expect(edgesOf(host)).toEqual({ top: 20, right: 970, bottom: 640, left: 40 });
    expect(edgesOf({ width: 10, height: 5 })).toEqual({ top: 0, right: 10, bottom: 5, left: 0 });
  });

  test('the bubble stays inside the insets at the left, right and bottom', () => {
    const size = { width: 300, height: 40 };
    const at = (x: number, y: number) =>
      placeBubble({ box: { x, y, width: 50, height: 100 }, size, host, top: 90 });
    expect(at(0, 300)?.x).toBe(48);
    expect(at(950, 300)?.x).toBe(970 - 300 - 8);
    // No room above, and below it would reach into the bottom inset.
    const tall = { x: 400, y: 100, width: 50, height: 480 };
    const y = placeBubble({ box: tall, size, host, top: 90 })?.y ?? 0;
    expect(y + size.height).toBeLessThanOrEqual(640 - 8);
  });

  test('a bubble that grew while it stays put keeps inside the side insets', () => {
    const box = { x: 100, y: 100, width: 50, height: 50 };
    const keep = (x: number) =>
      keepAnchor({ key: 'a', box, at: { x, y: 9 } }, 'a', box, { width: 300, height: 40 }, host, 8);
    expect(keep(900)).toEqual({ x: 662, y: 9 });
    expect(keep(0)).toEqual({ x: 48, y: 9 });
  });

  test('a sub-bubble goes above when the bottom inset leaves no room below', () => {
    const parent = { x: 300, y: 560, width: 300, height: 40 };
    const chip = { x: 400, width: 30 };
    const size = { width: 100, height: 40 };
    expect(placeSub({ parent, chip, size, host }).up).toBe(true);
    expect(placeSub({ parent, chip, size, host: { width: 1000, height: 700 } }).up).toBe(false);
  });

  test('menus and submenus keep inside the insets', () => {
    const size = { width: 200, height: 300 };
    expect(placeMenu({ x: 5, y: 5 }, { width: 200, height: 640 }, host)).toEqual({
      x: 48,
      y: 28,
    });
    // Pressed under the bar at the right: beside it, not under it.
    expect(placeMenu({ x: 995, y: 100 }, size, host)).toEqual({ x: 762, y: 102 });
    expect(placeMenu({ x: 900, y: 600 }, size, host)).toEqual({ x: 698, y: 298 });
    const parent = { x: 600, y: 300, width: 200, height: 300 };
    const sub = placeSubmenu(parent, { ...parent, y: 560, height: 28 }, size, host);
    expect(sub).toEqual({ x: 402, y: 640 - 8 - 300 });
  });

  test('a menu moved off the watermark does not go into the top inset', () => {
    const rect = { x: 500, y: 40, width: 200, height: 300 };
    const watermark = { x: 650, y: 320, width: 100, height: 22 };
    expect(keepClear(rect, [watermark], insets)).toEqual({ x: 448, y: 40 });
    expect(keepClear(rect, [watermark])).toEqual({ x: 500, y: 18 });
  });

  test('a bar on the bottom edge rises by the same amount with or without a bottom inset', () => {
    const zoom = { right: 300, width: 288, bottom: 12 };
    const at = (inset: number, bar = zoom) => ({
      editor: { bottom: 800 },
      bar,
      watermark: { left: 250, width: 110, top: 762 - inset },
      inset,
    });
    expect(barLift(at(0))).toBe(34);
    expect(barLift(at(60))).toBe(34);
    expect(barLift(at(60, { ...zoom, right: 200, width: 188 }))).toBe(0);
    // Reading mode's bar sits higher to begin with, and ends up in the same place.
    const reading = { right: 349, width: 308, bottom: 18 };
    expect(barLift(at(0, reading))).toBe(28);
    expect(barLift(at(60, reading))).toBe(28);
    expect(barLift(at(0, { ...reading, right: 242 }))).toBe(0);
    expect(barLift(at(0, { ...reading, right: 243 }))).toBe(28);
    // Hidden, it asks for none.
    expect(barLift(at(0, { ...reading, right: 0, width: 0 }))).toBe(0);
  });
});
