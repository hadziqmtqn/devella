// The export dialog while the app loads another document (#356): the dialog is about the one it was
// opened on, so another one closes it, and a newer version of the same one shows in it.

import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { BLUE, el, openPage, RED, type Server, WIDE } from './host-assets-helpers';
import { apart, colorsIn, openTrip, PAPER, showInstead } from './host-export-helpers';

// Else the Export button is in the More menu.
test.use({ viewport: WIDE });

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

const dialog = (page: Page) => el(page, 'left').locator('.devella-export');
const preview = (page: Page) => dialog(page).locator('.devella-export-preview img');
const button = (page: Page) => el(page, 'left').locator('.devella-export-button');
const go = (page: Page) => dialog(page).locator('.devella-export-go');

/** The SVG the preview shows; empty while there is none. */
const shown = (page: Page) =>
  preview(page).evaluate(async (img: HTMLImageElement) =>
    img.src ? (await fetch(img.src)).text() : '',
  );

/** Presses Export; resolves to the file that is saved then. */
async function save(page: Page, press = () => go(page).click()) {
  const saving = page.waitForEvent('download');
  await press();
  const file = await saving;
  const bytes = await readFile(await file.path());
  return { name: file.suggestedFilename(), base64: bytes.toString('base64') };
}

test('another note closes the dialog; opened again, it is about that one', async ({ page }) => {
  const { budget } = await openTrip(page, server);
  await button(page).click();
  await expect(dialog(page)).toBeVisible();
  await showInstead(page, budget);
  await expect(dialog(page)).toBeHidden();
  server.answer();
  await expect(preview(page)).not.toHaveAttribute('src');
  // The editor has its keys back.
  await expect(el(page, 'left').locator('svg.devella-canvas')).toBeFocused();

  await button(page).click();
  await expect.poll(() => shown(page)).toContain('#3b7fc4');
  expect(await shown(page)).not.toContain('#fffdf9');
  expect((await save(page)).name).toBe('budget-p1.png');
  await expect(dialog(page)).toBeHidden();
});

test('a file being saved when another note is shown is still saved', async ({ page }) => {
  const { budget } = await openTrip(page, server);
  await button(page).click();
  await dialog(page).locator('[data-row="scale"] [data-value="1"]').click();
  const { name, base64 } = await save(page, async () => {
    await go(page).click();
    await expect(go(page)).toHaveText('Preparing…');
    await showInstead(page, budget);
    await expect(dialog(page)).toBeHidden();
    server.answer();
  });
  expect(name).toBe('trip-p1.png');
  const [[picture = [], paper = []] = []] = await colorsIn(page, base64);
  expect(apart(picture, RED)).toBeLessThan(8);
  expect(apart(paper, PAPER)).toBeLessThan(8);
});

test('a newer version of the note shows in the dialog, also without the chosen page', async ({
  page,
}) => {
  const { trip } = await openTrip(page, server);
  server.answer();
  await button(page).click();
  await expect.poll(() => shown(page)).toContain('data:image/');
  await dialog(page).locator('[data-row="scale"] [data-value="1"]').click();
  const [, second] = trip.sheets;
  const newer = {
    ...trip,
    sheets: [{ ...second, paper: { ...second.paper, color: '#3b7fc4' } }],
    elements: [trip.elements[1]],
  };
  await el(page, 'left').evaluate((node: DevellaCanvas, doc) => {
    node.document = doc;
  }, newer);
  await expect.poll(() => shown(page)).toContain('#3b7fc4');
  expect(await shown(page)).toContain('data:image/');
  await expect(dialog(page)).toBeVisible();
  const { name, base64 } = await save(page);
  expect(name).toBe('trip-p2.png');
  const [[picture = [], paper = []] = []] = await colorsIn(page, base64);
  expect(apart(picture, RED)).toBeLessThan(8);
  expect(apart(paper, BLUE)).toBeLessThan(8);
});

test('the dialog keeps its keys when the newer version has nothing selected any more', async ({
  page,
}) => {
  const { trip } = await openTrip(page, server);
  server.answer();
  await el(page, 'left').evaluate((node: DevellaCanvas) => node.editor?.setSelection(['on_p1']));
  await button(page).click();
  const scope = (value: string) =>
    dialog(page).locator(`[data-row="scope"] [data-value="${value}"]`);
  await expect(scope('selection')).toBeFocused();
  await el(page, 'left').evaluate(
    (node: DevellaCanvas, doc) => {
      node.document = doc;
    },
    { ...trip, elements: [trip.elements[1]] },
  );
  await expect(scope('selection')).toBeDisabled();
  await expect(scope('page')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});
