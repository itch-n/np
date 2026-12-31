import { test, expect } from '@playwright/test';

const shield = code => `image.place[href="img/np/${code}.png"]`;

test('tooltip shows the hovered emblem and stays hidden after a quick leave', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#replay-btn')).toBeEnabled({ timeout: 15000 });
  await page.waitForTimeout(2300); // let the reveal animation finish, as in replay.spec.js

  const tooltip = page.locator('.tooltip');

  await page.dispatchEvent(shield('acad'), 'mouseover');
  await expect(tooltip).toBeVisible();
  await page.dispatchEvent(shield('acad'), 'mouseout');
  await page.dispatchEvent(shield('yose'), 'mouseover');
  await expect(tooltip).toBeVisible();
  await expect(tooltip.locator('img')).toHaveAttribute('src', 'img/np/yose.png');

  // Leaving before the emblem decodes must not let the pending show reopen the tooltip.
  // Fire both events in one task so the decode can't finish in between.
  await page.dispatchEvent(shield('yose'), 'mouseout');
  await page.evaluate(sel => {
    const el = document.querySelector(sel);
    el.dispatchEvent(new MouseEvent('mouseover'));
    el.dispatchEvent(new MouseEvent('mouseout'));
  }, shield('zion'));
  await page.waitForTimeout(300);
  await expect(tooltip).toBeHidden();
});
