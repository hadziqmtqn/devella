import { expect, test } from '@playwright/test';

test('playground loads @devella/web from source', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Devella playground');
  await expect(page.locator('body')).toHaveAttribute('data-schema-version', '2');
});
