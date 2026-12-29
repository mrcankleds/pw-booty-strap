import { expect, test } from '@playwright/test';
import { BaseLocator } from '../../../src/pom/index.ts';

const HTML = `
<button id="b" onclick="document.getElementById('out').textContent = 'clicked'">Go</button>
<input aria-label="Name" />
<p id="out">idle</p>
<p id="hidden" hidden>secret</p>`;

test.describe('BaseLocator', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(HTML);
    });

    test('click clicks the element', async ({ page }) => {
        await new BaseLocator(page.locator('#b')).click();
        await expect(page.locator('#out')).toHaveText('clicked');
    });

    test('expectVisible passes for a visible element and fails for a hidden one', async ({
        page,
    }) => {
        await new BaseLocator(page.locator('#b')).expectVisible();
        await expect(new BaseLocator(page.locator('#hidden')).expectVisible()).rejects.toThrow();
    });

    test('expectText matches strings and regular expressions', async ({ page }) => {
        const out = new BaseLocator(page.locator('#out'));
        await out.expectText('idl');
        await out.expectText(/^idle$/);
    });

    test('expectText fails when the text differs', async ({ page }) => {
        const out = new BaseLocator(page.locator('#out'));
        await expect(out.expectText('nope')).rejects.toThrow(/toContainText/);
    });

    test('expectExactText needs the whole text', async ({ page }) => {
        const out = new BaseLocator(page.locator('#out'));
        await out.expectExactText('idle');
        await out.expectExactText(/^idle$/u);
        await expect(out.expectExactText('idl', { timeout: 100 })).rejects.toThrow(/toHaveText/u);
    });

    test('actions take the options of Playwright, and assertions a timeout', async ({ page }) => {
        const go = new BaseLocator(page.locator('#b'));
        await go.click({ trial: true });
        await expect(page.locator('#out')).toHaveText('idle');
        await go.click({ position: { x: 2, y: 2 } });
        await expect(page.locator('#out')).toHaveText('clicked');

        const missing = new BaseLocator(page.locator('#missing'));
        const start = Date.now();
        await expect(missing.click({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.hover({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.press('Enter', { timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.text({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectVisible({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectText('x', { timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectValue('x', { timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectCount(1, { timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectEnabled({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(missing.expectDisabled({ timeout: 50 })).rejects.toThrow(/50ms/u);
        await expect(go.expectHidden({ timeout: 50 })).rejects.toThrow(/50ms/u);
        expect(Date.now() - start).toBeLessThan(4000);
        // @ts-expect-error -- the options are those of Playwright, so a wrong name is rejected
        await go.click({ forse: true });
    });
});

const FORM_HTML = `
<input type="checkbox" id="c" aria-label="Agree" />
<select id="s" multiple><option value="a">A</option><option value="b">B</option><option value="c">C</option></select>
<input id="t" aria-label="Text" value="start" />
<button id="h" onmouseover="this.textContent = 'hovered'">Hover me</button>
<p id="out">idle</p>
<ul><li>one</li><li>two</li></ul>
<button id="on">On</button><button id="off" disabled>Off</button>
<p id="vis">shown</p>
<script>
document.getElementById('t').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('out').textContent = 'entered';
});
</script>`;

test.describe('BaseLocator extras', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(FORM_HTML);
    });

    test('hover triggers mouseover', async ({ page }) => {
        await new BaseLocator(page.locator('#h')).hover();
        await expect(page.locator('#h')).toHaveText('hovered');
    });

    test('press, expectValue and text', async ({ page }) => {
        const input = new BaseLocator(page.locator('#t'));
        await input.expectValue('start');
        await input.expectValue(/^st/u);
        await input.press('Enter');
        expect(await new BaseLocator(page.locator('#out')).text()).toBe('entered');
    });

    test('expectCount, expectHidden, expectEnabled and expectDisabled', async ({ page }) => {
        await new BaseLocator(page.locator('li')).expectCount(2);
        await new BaseLocator(page.locator('#missing')).expectHidden();
        await new BaseLocator(page.locator('#on')).expectEnabled();
        await new BaseLocator(page.locator('#off')).expectDisabled();
        await expect(new BaseLocator(page.locator('#vis')).expectHidden()).rejects.toThrow();
        await expect(new BaseLocator(page.locator('li')).expectCount(3)).rejects.toThrow();
    });
});
