import { expect, test } from '@playwright/test';

// This test is self-contained so it passes offline. To test a real site, replace
// page.setContent(...) with: await page.goto('https://your-site.example');
test('clicking a button updates the page', async ({ page }) => {
  await page.setContent(
    '<button onclick="this.textContent = \'Clicked\'">Click me</button>',
  );

  await page.getByRole('button', { name: 'Click me' }).click();

  await expect(page.getByRole('button', { name: 'Clicked' })).toBeVisible();
});
