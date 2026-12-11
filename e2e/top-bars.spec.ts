// The three bars across the top (#175): the same height and inner padding, the Devella wordmark
// kept down to the narrow (mobile) size (under 740 px), where only the Pages button stays (#187), and no bar
// ever meeting another, the toolbar always in the top row.

import { expect, type Page, test } from '@playwright/test';

const canvas = (page: Page) => page.locator('devella-canvas');

// Each bar's box, inner padding and the heights of its buttons, or null when it is hidden.
const bars = (page: Page) =>
  canvas(page).evaluate((el) => {
    const root = el.shadowRoot;
    const measure = (selector: string) => {
      const bar = root?.querySelector<HTMLElement>(selector);
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      if (r.width === 0) return null;
      const css = getComputedStyle(bar);
      const buttons = [...bar.querySelectorAll<HTMLElement>(':scope > button')]
        .filter((b) => b.getBoundingClientRect().width > 0)
        .map((b) => Math.round(b.getBoundingClientRect().height));
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        height: Math.round(r.height),
        padding: [css.paddingTop, css.paddingLeft, css.paddingBottom].join(' '),
        paddingRight: css.paddingRight,
        buttons,
      };
    };
    const mark = root?.querySelector<HTMLElement>('.devella-brand-mark');
    return {
      brand: measure('.devella-brand'),
      toolbar: measure('.devella-toolbar'),
      actions: measure('.devella-actions'),
      mark: mark ? mark.getBoundingClientRect().width > 0 : false,
    };
  });

test('the three bars share their height, inner padding and button size', async ({ page }) => {
  for (const width of [1400, 1000, 813]) {
    await page.setViewportSize({ width, height: 700 });
    if (width === 1400) await page.goto('/');
    await expect.poll(async () => (await bars(page)).mark).toBe(true);
    const { brand, toolbar, actions } = await bars(page);
    for (const bar of [brand, toolbar, actions]) {
      expect(bar?.height, `at ${width}px`).toBe(46);
      expect(bar?.top).toBe(12);
    }
    expect(toolbar?.padding).toBe('4px 4px 4px');
    expect(actions?.padding).toBe('4px 4px 4px');
    expect(actions?.paddingRight).toBe('4px');
    expect(brand?.padding).toBe('0px 4px 0px');
    expect(new Set([...(toolbar?.buttons ?? []), ...(actions?.buttons ?? [])])).toEqual(
      new Set([38]),
    );
  }
});

test('the wordmark stays down to 740 px and no bar meets another, 360 to 1600 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 700 });
  await page.goto('/');
  // What is wrong at this width ('' when nothing): a missing wordmark or two bars meeting.
  const problems = async (width: number) => {
    const { brand, toolbar, actions, mark } = await bars(page);
    if (!brand || !toolbar || !actions) return 'a bar is missing';
    const wrong: string[] = [];
    if (!mark && width >= 740) wrong.push('no wordmark');
    if (mark && width < 740) wrong.push('a wordmark on a narrow screen');
    if (brand.right + 10 > actions.left) wrong.push('brand meets actions');
    if (toolbar.top !== 12) wrong.push('toolbar not in the top row');
    if (brand.right + 10 > toolbar.left + 0.5) wrong.push('brand meets toolbar');
    if (toolbar.right + 10 > actions.left + 0.5) wrong.push('toolbar meets actions');
    return wrong.length ? `${wrong.join(', ')} at ${width}px` : '';
  };
  for (let width = 1600; width >= 360; width -= 40) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(() => problems(width)).toBe('');
  }
});
