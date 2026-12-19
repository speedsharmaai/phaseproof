import { test, expect } from '@playwright/test';
import { shot } from './shots.mjs';

test('the page opens and shows its heading', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await shot(page.locator('h1'), 'heading', testInfo);
  await page.getByRole('textbox').first().fill('a draft');
  await shot(page, 'page-with-a-draft', testInfo);
});
