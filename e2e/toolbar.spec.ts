import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const slot = (page: Page, id: string) => bar(page).locator(`[data-slot="${id}"]`);
const menu = (page: Page) => canvas(page).locator('.devella-tool-menu');
const tool = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const SIZES = [
  // The tool buttons (Hand since #226), then Undo and Redo (#149).
  { width: 1440, height: 900, size: 'full', at: 'top', buttons: 11 },
  { width: 820, height: 1180, size: 'grouped', at: 'top', buttons: 10 },
  // A narrow screen keeps it in the top row, scrolling sideways (#187).
  { width: 390, height: 844, size: 'mobile', at: 'top', buttons: 10 },
] as const;

for (const s of SIZES) {
  test.describe(`at ${s.width} px`, () => {
    test.beforeEach(({ page }) => open(page, s.width, s.height));

    test(`${s.buttons} buttons at the ${s.at}, clear of the zoom bar and the watermark`, async ({
      page,
    }) => {
      await expect(bar(page)).toHaveAttribute('data-size', s.size);
      const shown = bar(page).locator('button:visible');
      await expect(shown).toHaveCount(s.buttons);
      const box = (await bar(page).boundingBox()) as Box;
      expect(box.y).toBeLessThan(20);
      // Every button can be brought on screen (a narrow toolbar scrolls sideways when it does not
      // fit); the page itself never scrolls sideways.
      for (const b of await shown.all()) {
        await b.scrollIntoViewIfNeeded();
        const r = (await b.boundingBox()) as Box;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(s.width);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(s.width);
      const zoom = (await canvas(page).locator('.devella-zoom').boundingBox()) as Box;
      const mark = (await canvas(page).locator('[data-devella-watermark]').boundingBox()) as Box;
      expect(overlaps(box, zoom)).toBe(false);
      expect(overlaps(box, mark)).toBe(false);
    });

    test('a click picks a tool and shows it pressed', async ({ page }) => {
      await slot(page, 'note').click();
      expect(await tool(page)).toBe('note');
      await expect(slot(page, 'note')).toHaveAttribute('aria-pressed', 'true');
      await expect(slot(page, 'select')).toHaveAttribute('aria-pressed', 'false');
      // The lasso is built (#30).
      await slot(page, 'lasso').click();
      expect(await tool(page)).toBe('lasso');
      await expect(slot(page, 'lasso')).toHaveAttribute('aria-pressed', 'true');
    });

    test('the shape group remembers its last tool; a click picks it, resting opens its menu', async ({
      page,
    }) => {
      const shape = slot(page, 'shape');
      await expect(shape).toHaveAttribute('data-tool', 'rect');
      await shape.click();
      expect(await tool(page)).toBe('rect');
      await expect(menu(page)).toHaveCount(0);
      // A second mouse click picks it again (the prototype's): no menu.
      await shape.click();
      expect(await tool(page)).toBe('rect');
      await expect(menu(page)).toHaveCount(0);
      // The mouse opens the menu by resting on the button, once it has come back to it.
      await page.mouse.move(5, 5);
      await shape.hover();
      await expect(menu(page)).toBeVisible();
      await expect(shape).toHaveAttribute('aria-expanded', 'true');
      const m = (await menu(page).boundingBox()) as Box;
      const b = (await bar(page).boundingBox()) as Box;
      if (s.at === 'top') expect(m.y).toBeGreaterThan(b.y + b.height);
      else expect(m.y + m.height).toBeLessThan(b.y);
      await menu(page).getByRole('menuitemradio', { name: 'Ellipse' }).click();
      expect(await tool(page)).toBe('ellipse');
      await expect(menu(page)).toHaveCount(0);
      await expect(shape).toHaveAttribute('data-tool', 'ellipse');
      // Back to select and to the group: one click gives the ellipse again.
      await page.keyboard.press('v');
      expect(await tool(page)).toBe('select');
      await shape.click();
      expect(await tool(page)).toBe('ellipse');
    });

    test('the Insert menu shows its items with keys; a key picks one', async ({ page }) => {
      await slot(page, 'insert').click();
      const items = menu(page).getByRole('menuitem');
      await expect(items).toHaveText([
        /To-do list\s*C/,
        /Table\s*G/,
        /Image.*I/,
        /Stickers/,
        /Library/,
        /Washi tape.*W/,
      ]);
      // Image opens the file picker (images.spec.ts), Stickers the sticker picker (tape.spec.ts),
      // Library its panel (library.spec.ts).
      for (const name of [/^Image/, /^Stickers/, /^Library/, /^Washi tape/]) {
        await expect(menu(page).getByRole('menuitem', { name })).not.toHaveAttribute(
          'aria-disabled',
          'true',
        );
      }
      await menu(page).getByRole('menuitem', { name: 'To-do list' }).click();
      expect(await tool(page)).toBe('todo');
      await expect(menu(page)).toHaveCount(0);

      // From the keyboard: Down opens it with focus inside, a key picks, Esc closes.
      await slot(page, 'insert').focus();
      await page.keyboard.press('ArrowDown');
      await expect(menu(page).getByRole('menuitem', { name: 'To-do list' })).toBeFocused();
      await page.keyboard.press('g');
      expect(await tool(page)).toBe('table');
      await slot(page, 'insert').focus();
      await page.keyboard.press('ArrowDown');
      await expect(menu(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu(page)).toHaveCount(0);
      await expect(slot(page, 'insert')).toBeFocused();
      expect(await tool(page)).toBe('table');
    });
  });
}

test.describe('keyboard', () => {
  test.beforeEach(({ page }) => open(page, 1440, 900));

  test("the spec's tool keys pick tools; keys for tools not built yet do nothing", async ({
    page,
  }) => {
    await svg(page).focus();
    const keys: [string, string][] = [
      ['t', 'text'],
      ['n', 'note'],
      ['r', 'rect'],
      ['o', 'ellipse'],
      ['d', 'diamond'],
      ['l', 'line'],
      ['a', 'arrow'],
      ['h', 'highlighter'],
      ['p', 'pen'],
      ['e', 'eraser'],
      ['c', 'todo'],
      ['g', 'table'],
      ['s', 'lasso'],
      ['v', 'select'],
    ];
    for (const [key, name] of keys) {
      await page.keyboard.press(key);
      expect(await tool(page)).toBe(name);
    }
    // I needs a place to keep pictures; W picks washi tape (#35).
    await page.keyboard.press('i');
    expect(await tool(page)).toBe('select');
    await page.keyboard.press('w');
    expect(await tool(page)).toBe('washi');
    await page.keyboard.press('v');
    // A key's tool shows in its group.
    await page.keyboard.press('d');
    await expect(slot(page, 'shape')).toHaveAttribute('data-tool', 'diamond');
    await expect(slot(page, 'shape')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    expect(await tool(page)).toBe('select');
  });

  test('arrows move along the toolbar, Down opens a group, Enter picks', async ({ page }) => {
    await slot(page, 'select').focus();
    await page.keyboard.press('ArrowRight');
    await expect(slot(page, 'lasso')).toBeFocused();
    await page.keyboard.press('End');
    await expect(slot(page, 'redo')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(slot(page, 'insert')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(slot(page, 'shape')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('menuitemradio', { name: 'Rectangle' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(menu(page).getByRole('menuitemradio', { name: 'Diamond' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await tool(page)).toBe('diamond');
    await expect(menu(page)).toHaveCount(0);
    // One tab stop: the toolbar's roving focus.
    await expect(bar(page).locator('button[tabindex="0"]')).toHaveCount(1);
  });

  test('a tooltip names the tool and its key', async ({ page }) => {
    await slot(page, 'text').hover();
    const tip = canvas(page).locator('.devella-tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(/Text\s*T/);
    await svg(page).hover({ position: { x: 600, y: 500 } });
    await expect(tip).toBeHidden();
  });

  test('a press outside closes a menu', async ({ page }) => {
    await slot(page, 'insert').click();
    await expect(menu(page)).toBeVisible();
    await svg(page).click({ position: { x: 600, y: 500 } });
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe('hover', () => {
  test.beforeEach(({ page }) => open(page, 1440, 900));

  const centre = async (page: Page, id: string) => {
    const b = (await slot(page, id).boundingBox()) as Box;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  test('resting the mouse on a group opens its menu; leaving button and menu closes it', async ({
    page,
  }) => {
    const shape = await centre(page, 'shape');
    await page.mouse.move(shape.x, shape.y);
    await expect(menu(page)).toBeVisible();
    await expect(slot(page, 'shape')).toHaveAttribute('aria-expanded', 'true');
    // Across the gap and into the menu: it stays.
    const m = (await menu(page).boundingBox()) as Box;
    await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2, { steps: 4 });
    await page.waitForTimeout(500);
    await expect(menu(page)).toBeVisible();
    // Away from both: it closes.
    await page.mouse.move(700, 600, { steps: 4 });
    await expect(menu(page)).toHaveCount(0);
    await expect(slot(page, 'shape')).toHaveAttribute('aria-expanded', 'false');
  });

  test('hovering another menu button switches menus; Insert+ opens on hover too', async ({
    page,
  }) => {
    const pen = await centre(page, 'pen');
    await page.mouse.move(pen.x, pen.y);
    await expect(menu(page)).toHaveAttribute('aria-label', /pen/i);
    const insert = await centre(page, 'insert');
    await page.mouse.move(insert.x, insert.y, { steps: 6 });
    await expect(menu(page)).toHaveCount(1);
    await expect(slot(page, 'insert')).toHaveAttribute('aria-expanded', 'true');
    await expect(slot(page, 'pen')).toHaveAttribute('aria-expanded', 'false');
  });

  test('a button whose menu opened on hover shows no tooltip over the menu', async ({ page }) => {
    const tip = canvas(page).locator('.devella-tooltip');
    // A tooltip showing on a neighbour switches to the next control quickly (40 ms), before
    // Shape▾'s menu opens (120 ms): it has to go once the menu opens.
    await slot(page, 'highlighter').hover();
    await expect(tip).toBeVisible();
    const shape = await centre(page, 'shape');
    await page.mouse.move(shape.x, shape.y, { steps: 4 });
    await expect(menu(page)).toBeVisible();
    await page.waitForTimeout(600);
    await expect(tip).toBeHidden();
    // Resting on it from cold: the tooltip never shows while the menu is open.
    await page.mouse.move(700, 600, { steps: 4 });
    await expect(menu(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.mouse.move(shape.x, shape.y);
    await expect(menu(page)).toBeVisible();
    await page.waitForTimeout(600);
    await expect(tip).toBeHidden();
  });

  test('a click on a hover-opened Insert+ keeps its menu open after the mouse leaves', async ({
    page,
  }) => {
    const insert = await centre(page, 'insert');
    await page.mouse.move(insert.x, insert.y);
    await expect(menu(page)).toBeVisible();
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(700, 600, { steps: 4 });
    await page.waitForTimeout(600);
    await expect(menu(page)).toBeVisible();
    await svg(page).click({ position: { x: 600, y: 500 } });
    await expect(menu(page)).toHaveCount(0);
  });

  test('a mouse passing quickly over the toolbar opens nothing', async ({ page }) => {
    const shape = await centre(page, 'shape');
    await page.mouse.move(shape.x - 300, shape.y);
    await page.mouse.move(shape.x + 300, shape.y, { steps: 3 });
    await page.mouse.move(700, 600);
    await page.waitForTimeout(400);
    await expect(menu(page)).toHaveCount(0);
  });

  test('a menu picked from the keyboard is not closed by the mouse', async ({ page }) => {
    await slot(page, 'insert').focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page)).toBeVisible();
    const insert = await centre(page, 'insert');
    await page.mouse.move(insert.x, insert.y);
    await page.mouse.move(700, 600, { steps: 4 });
    await page.waitForTimeout(600);
    await expect(menu(page)).toBeVisible();
  });
});

test.describe('hover timing', () => {
  test.beforeEach(({ page }) => open(page, 1440, 900));

  test('the Shape menu opens after 120 ms of rest and closes 260 ms after the mouse leaves', async ({
    page,
  }) => {
    // The pointer entering and leaving the button, and the menu coming and going, all timed in
    // the page by its own clock (a round trip to the test can take 100 ms on a slow runner).
    type Times = { enter?: number; leave?: number; open?: number; close?: number };
    await canvas(page).evaluate((el) => {
      const w = window as unknown as { menuTimes: Times };
      const times: Times = {};
      w.menuTimes = times;
      const root = el.shadowRoot ?? el;
      const button = root.querySelector('[data-slot="shape"]') as HTMLElement;
      button.addEventListener('pointerenter', () => {
        times.enter ??= performance.now();
      });
      button.addEventListener('pointerleave', () => {
        if (times.open !== undefined) times.leave ??= performance.now();
      });
      new MutationObserver(() => {
        const shown = root.querySelector('.devella-tool-menu') !== null;
        if (shown) times.open ??= performance.now();
        if (!shown && times.open !== undefined) times.close ??= performance.now();
      }).observe(root, { childList: true, subtree: true });
    });
    const times = () => page.evaluate(() => (window as unknown as { menuTimes: Times }).menuTimes);
    const b = (await slot(page, 'shape').boundingBox()) as Box;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await expect(menu(page)).toBeVisible();
    // Straight down, away from the button and the menu under it.
    await page.mouse.move(b.x - 200, b.y + b.height / 2);
    await expect(menu(page)).toHaveCount(0);
    const t = await times();
    expect((t.open as number) - (t.enter as number)).toBeGreaterThanOrEqual(110);
    // 260 ms (the prototype's), not 300; some slack for a slow runner's timers.
    const closing = (t.close as number) - (t.leave as number);
    expect(closing).toBeGreaterThanOrEqual(250);
    expect(closing).toBeLessThan(300);
  });

  test('a mouse click on Pen or Shape picks its last tool and closes the hover-opened menu', async ({
    page,
  }) => {
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('ellipse'));
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('select'));
    const shape = slot(page, 'shape');
    await shape.hover();
    await expect(menu(page)).toBeVisible();
    await shape.click();
    expect(await tool(page)).toBe('ellipse');
    await expect(menu(page)).toHaveCount(0);
    // While on, another click keeps it and opens nothing.
    await shape.click();
    expect(await tool(page)).toBe('ellipse');
    await expect(menu(page)).toHaveCount(0);
    const pen = slot(page, 'pen');
    await pen.click();
    expect(await tool(page)).toBe('pen');
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ page }) => open(page, 1440, 900));

  test('a tap on Shape opens and closes its menu; a tap in the menu picks', async ({ page }) => {
    const shape = slot(page, 'shape');
    await shape.tap();
    await expect(menu(page)).toBeVisible();
    await expect(shape).toHaveAttribute('aria-expanded', 'true');
    await shape.tap();
    await expect(menu(page)).toHaveCount(0);
    await shape.tap();
    await menu(page).getByRole('menuitemradio', { name: 'Diamond' }).tap();
    expect(await tool(page)).toBe('diamond');
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe('hover after a click', () => {
  test.beforeEach(({ page }) => open(page, 1440, 900));

  test('clicking a group picks its tool and no menu opens while the mouse rests there', async ({
    page,
  }) => {
    const b = (await slot(page, 'shape').boundingBox()) as Box;
    // Click at once, before the hover delay is up, then rest on the button.
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    expect(await tool(page)).toBe('rect');
    await page.waitForTimeout(400);
    await expect(menu(page)).toHaveCount(0);
    // Leaving and coming back opens it on hover again.
    await page.mouse.move(700, 600);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await expect(menu(page)).toBeVisible();
  });
});

test.describe('Undo, Redo and the colour bar (#149)', () => {
  test.beforeEach(({ page }) => open(page, 1440, 900));

  test('Undo and Redo after Insert, dimmed until there is something to do', async ({ page }) => {
    const undo = bar(page).getByRole('button', { name: 'Undo' });
    const redo = bar(page).getByRole('button', { name: 'Redo' });
    await expect(undo).toHaveAttribute('aria-disabled', 'true');
    await expect(redo).toHaveAttribute('aria-disabled', 'true');
    const order = await bar(page)
      .locator('[data-slot]')
      .evaluateAll((els) =>
        els
          .filter((el) => (el as HTMLElement).offsetParent)
          .map((el) => el.getAttribute('data-slot')),
      );
    expect(order.slice(-3)).toEqual(['insert', 'undo', 'redo']);

    const sheets = () =>
      canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().sheets.length);
    const before = await sheets();
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.addSheet());
    await expect(undo).not.toHaveAttribute('aria-disabled');
    await undo.click();
    expect(await sheets()).toBe(before);
    await expect(redo).not.toHaveAttribute('aria-disabled');
    await redo.click();
    expect(await sheets()).toBe((before ?? 0) + 1);
    await expect(redo).toHaveAttribute('aria-disabled', 'true');
  });

  test('the pen shows its next colour under the icon', async ({ page }) => {
    const pen = slot(page, 'pen');
    const bar14 = () =>
      pen.evaluate((el) => {
        const after = getComputedStyle(el, '::after');
        return { w: after.width, h: after.height, bg: after.backgroundColor };
      });
    expect((await bar14()).w).toBe('14px');
    expect((await bar14()).h).toBe('3px');
    await canvas(page).evaluate((el: DevellaCanvas) =>
      el.editor?.setDrawingDefaults('pen', { color: '#4cb48f' }),
    );
    await page.mouse.click(5, 5); // any press in the UI refreshes it
    await expect.poll(async () => (await bar14()).bg).toBe('rgb(76, 180, 143)');
  });
});
