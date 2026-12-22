import { test, expect } from '@playwright/test';
import { shot } from './shots.mjs';

test('a person sends a message and sees it in the list', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('#status')).toHaveText('Connected');
  await expect(page.locator('#send')).toBeEnabled();
  await shot(page.locator('h1'), 'heading', testInfo);
  await shot(page.locator('#status'), 'connected', testInfo);

  await page.locator('#text').pressSequentially('hello from the browser', { delay: 80 });
  await shot(page.locator('#composer'), 'composer', testInfo);

  await page.locator('#send').click();
  await expect(page.locator('#messages li').last()).toContainText('hello from the browser');
  await expect(page.locator('#text')).toHaveValue('');
  await shot(page.locator('#messages'), 'messages', testInfo);

  // Back in the box for the next message. It also ends the video on the whole page.
  await page.locator('#text').click();
  await expect(page.locator('#text')).toBeFocused();
});
