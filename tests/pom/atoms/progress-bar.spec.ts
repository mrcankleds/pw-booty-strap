import { expect, test } from '@playwright/test';
import { ProgressBar } from '../../../src/pom/atoms/index.ts';

const HTML = `
<div id="det" role="progressbar" aria-label="Upload" aria-valuenow="40" aria-valuemin="0" aria-valuemax="200" aria-valuetext="40 of 200 MB"></div>
<div id="indet" role="progressbar" aria-label="Loading"></div>
<div id="auto" role="progressbar" aria-label="Sync" aria-valuenow="0"></div>
<script>
  const auto = document.getElementById('auto');
  let n = 0;
  const timer = setInterval(() => {
    n += 25;
    auto.setAttribute('aria-valuenow', String(n));
    if (n >= 100) clearInterval(timer);
  }, 50);
</script>`;

test.describe('progress bar element', () => {
    test('reads a determinate bar', async ({ page }) => {
        await page.setContent(HTML);
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Upload' }));

        expect(await bar.value()).toBe(40);
        expect(await bar.min()).toBe(0);
        expect(await bar.max()).toBe(200);
        expect(await bar.percent()).toBe(20);
        expect(await bar.isIndeterminate()).toBe(false);
        expect(await bar.valueText()).toBe('40 of 200 MB');
        await bar.expectProgress(40);
    });

    test('reads an indeterminate bar with default range', async ({ page }) => {
        await page.setContent(HTML);
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Loading' }));

        expect(await bar.value()).toBeUndefined();
        expect(await bar.min()).toBe(0);
        expect(await bar.max()).toBe(100);
        expect(await bar.percent()).toBeUndefined();
        expect(await bar.isIndeterminate()).toBe(true);
        expect(await bar.valueText()).toBeNull();
        await bar.expectIndeterminate();
    });

    test('waits for a script-driven bar to complete', async ({ page }) => {
        await page.setContent(HTML);
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Sync' }));

        await bar.expectComplete({ timeout: 5000 });
        expect(await bar.percent()).toBe(100);
    });

    test('expectComplete follows a maximum that changes while it retries', async ({ page }) => {
        await page.setContent(`<div role="progressbar" aria-label="Files" aria-valuenow="0"></div>
<script>setTimeout(() => {
    const bar = document.querySelector('div');
    bar.setAttribute('aria-valuemax', '3');
    bar.setAttribute('aria-valuenow', '3');
}, 200);</script>`);

        await new ProgressBar(page.getByRole('progressbar')).expectComplete({ timeout: 2000 });
    });

    test('expectProgress fails when the value differs', async ({ page }) => {
        await page.setContent(HTML);
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Upload' }));

        await expect(bar.expectProgress(41)).rejects.toThrow();
    });
});

test.describe('native progress element', () => {
    const nativeHtml = `
<progress aria-label="Upload" max="200" value="40"></progress>
<progress aria-label="Ratio" value="0.5"></progress>
<progress aria-label="Loading"></progress>
<iframe srcdoc="<progress aria-label='Framed' value='1'></progress>"></iframe>`;

    test.beforeEach(async ({ page }) => {
        await page.setContent(nativeHtml);
    });

    test('reads and asserts a determinate bar', async ({ page }) => {
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Upload' }));
        expect([await bar.value(), await bar.min(), await bar.max()]).toEqual([40, 0, 200]);
        const percent = await bar.percent();
        expect(percent).toBe(20);
        await bar.expectProgress(40);
        await expect(bar.expectProgress(41, { timeout: 200 })).rejects.toThrow();
        await expect(bar.expectIndeterminate({ timeout: 200 })).rejects.toThrow();
        await expect(bar.expectComplete({ timeout: 200 })).rejects.toThrow();
    });

    test('has a default maximum of 1', async ({ page }) => {
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Ratio' }));
        const max = await bar.max();
        expect(max).toBe(1);
        await bar.expectProgress(0.5);
        const framed = new ProgressBar(
            page.frameLocator('iframe').getByRole('progressbar', { name: 'Framed' }),
        );
        await framed.expectComplete();
    });

    test('reads a bar with no value as indeterminate', async ({ page }) => {
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Loading' }));
        const value = await bar.value();
        expect(value).toBeUndefined();
        await bar.expectIndeterminate();
        await expect(bar.expectProgress(0, { timeout: 200 })).rejects.toThrow();
    });

    test('a missing bar is not indeterminate', async ({ page }) => {
        const bar = new ProgressBar(page.getByRole('progressbar', { name: 'Missing' }));
        await expect(bar.expectIndeterminate({ timeout: 200 })).rejects.toThrow();
    });
});
