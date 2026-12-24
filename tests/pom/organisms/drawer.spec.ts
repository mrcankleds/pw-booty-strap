import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Drawer } from '../../../src/pom/organisms/drawer/index.ts';

function temporaryHtml(side: 'left' | 'right'): string {
    return `
<style>
  [role=dialog] { position: fixed; top: 0; bottom: 0; ${side}: 0; width: 200px; background: #eee; z-index: 2; }
  [hidden] { display: none !important; }
  #backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 1; }
</style>
<button id="open">Open menu</button>
<div id="backdrop" hidden></div>
<section role="dialog" aria-modal="true" aria-label="Menu" hidden onkeydown="if (event.key === 'Escape') hide()">
  <h2>Menu</h2>
  <button id="close" onclick="hide()">Close</button>
  <button onclick="document.body.dataset.saved = 'true'">Save</button>
</section>
<script>
  const panel = document.querySelector('[role=dialog]');
  const backdrop = document.getElementById('backdrop');
  const opener = document.getElementById('open');
  function show() { panel.hidden = false; backdrop.hidden = false; document.getElementById('close').focus(); }
  function hide() { panel.hidden = true; backdrop.hidden = true; opener.focus(); }
  opener.onclick = show;
  backdrop.onclick = hide;
</script>`;
}

const PERSISTENT_HTML = `
<style>nav { position: fixed; top: 0; bottom: 0; left: 0; width: 160px; background: #ddd; } [hidden] { display: none !important; }</style>
<button style="position: fixed; right: 0; top: 0" onclick="const n = document.querySelector('nav'); n.hidden = !n.hidden">Toggle navigation</button>
<nav aria-label="Primary">Links</nav>`;

test.describe('drawer component', () => {
    test('opens from an external trigger and closes with the close button', async ({ page }) => {
        await page.setContent(temporaryHtml('left'));
        const header = page.getByRole('heading', { name: 'Menu' });
        const drawer = new Drawer(page.getByRole('dialog', { name: 'Menu' }), {
            trigger: 'Open menu',
            closeButton: 'Close',
            overlay: page.locator('#backdrop'),
            side: 'left',
            elements: { save: button('Save') },
            header,
        });

        await drawer.expectClosed();
        expect(await drawer.isClosed()).toBe(true);
        await drawer.open();
        await drawer.open();
        expect(await drawer.isOpen()).toBe(true);
        await drawer.expectFocusInside();
        expect(drawer.locators.header).toBe(header);
        expect(drawer.locators.triggerButton).toBeDefined();
        await expect(header).toBeVisible();
        await drawer.elements.save.click();
        await expect(page.locator('body')).toHaveAttribute('data-saved', 'true');
        await drawer.close();
        await drawer.expectFocusReturned();
    });

    test('closes with Escape and returns focus', async ({ page }) => {
        await page.setContent(temporaryHtml('left'));
        const drawer = new Drawer(page.getByRole('dialog'), { trigger: 'Open menu' });

        await drawer.open();
        await drawer.expectFocusInside();
        await drawer.closeWithEscape();
        await drawer.expectFocusReturned();
    });

    test('close falls back to Escape without a close button', async ({ page }) => {
        await page.setContent(temporaryHtml('left'));
        const drawer = new Drawer(page.getByRole('dialog'), { trigger: 'Open menu' });

        await drawer.open();
        await drawer.close();
        await drawer.expectClosed();
    });

    for (const side of ['left', 'right'] as const) {
        test(`closes by clicking the overlay and asserts the ${side} side`, async ({ page }) => {
            await page.setContent(temporaryHtml(side));
            const drawer = new Drawer(page.getByRole('dialog'), {
                trigger: 'Open menu',
                overlay: (root) => root.page().locator('#backdrop'),
                side,
            });

            await drawer.open();
            await drawer.expectSide();
            await drawer.expectSide(side);
            await drawer.closeByOverlay();
            await drawer.expectFocusReturned();
        });
    }

    test('expectSide fails for the wrong edge', async ({ page }) => {
        await page.setContent(temporaryHtml('left'));
        const drawer = new Drawer(page.getByRole('dialog'), { trigger: 'Open menu' });

        await drawer.open();
        await expect(drawer.expectSide('right')).rejects.toThrow();
    });

    test('toggles a persistent drawer from its trigger', async ({ page }) => {
        await page.setContent(PERSISTENT_HTML);
        const drawer = new Drawer(page.getByRole('navigation', { name: 'Primary' }), {
            trigger: 'Toggle navigation',
            side: 'left',
        });

        await drawer.expectOpen();
        await drawer.expectSide();
        await drawer.toggle();
        await drawer.expectClosed();
        await drawer.open();
        await drawer.toggle();
        await drawer.expectClosed();
    });

    test('throws clearly when a required control is missing', async ({ page }) => {
        await page.setContent(temporaryHtml('left'));
        const drawer = new Drawer(page.getByRole('dialog'), {});

        await expect(drawer.open()).rejects.toThrow('no trigger configured');
        await expect(drawer.toggle()).rejects.toThrow('no trigger configured');
        await expect(drawer.expectFocusReturned()).rejects.toThrow('no trigger configured');
        await expect(drawer.closeByOverlay()).rejects.toThrow('no overlay configured');
        await expect(drawer.expectSide()).rejects.toThrow('has no side');
    });

    test('rejects duplicate names', ({ page }) => {
        const root = page.getByRole('dialog');
        expect(
            () =>
                new Drawer(root, {
                    closeButton: 'Close',
                    elements: { closeButton: root },
                }),
        ).toThrow('"closeButton" is defined more than once (closeButton, elements.closeButton)');
        expect(
            () =>
                new Drawer(root, {
                    trigger: 'Open menu',
                    elements: { triggerButton: root },
                }),
        ).toThrow('"triggerButton" is defined more than once (trigger, elements.triggerButton)');
        expect(() => new Drawer(root, { overlay: root, elements: { overlay: root } })).toThrow(
            '"overlay" is defined more than once (overlay, elements.overlay)',
        );
    });
});

export type TTypedDrawerSaveLocator = Drawer<{
    elements: { save: ElementDescriptor<Button> };
}>['locators']['save'];

type TCancelDrawer = Drawer<{ elements: { cancel: ElementDescriptor<Button> } }>;
// @ts-expect-error save was not configured
export type TUnavailableDrawerElement = TCancelDrawer['elements']['save'];

const LATE_HTML = `
<style>
  [role=dialog] { position: fixed; top: 0; bottom: 0; left: 0; width: 200px; z-index: 2; }
  [hidden] { display: none !important; }
  #backdrop { position: fixed; inset: 0; z-index: 1; }
</style>
<button style="position: fixed; right: 0; top: 0; z-index: 3" onclick="setTimeout(show, 300)">Show</button>
<div id="backdrop" hidden onclick="hide()"></div>
<section role="dialog" aria-label="Late" hidden>
  <button onclick="hide()">Close</button>
</section>
<script>
  const panel = document.querySelector('[role=dialog]');
  const backdrop = document.getElementById('backdrop');
  function show() { panel.hidden = false; backdrop.hidden = false; document.body.dataset.shown = 'true'; }
  function hide() { panel.hidden = true; backdrop.hidden = true; }
  document.onkeydown = (event) => {
    if (event.key !== 'Escape') return;
    document.body.dataset.escaped = 'true';
    hide();
  };
</script>`;

const CLOSERS = ['close', 'closeWithEscape', 'closeByOverlay'] as const;

test.describe('closing a drawer', () => {
    test.beforeEach(async ({ page }) => {
        await page.setContent(LATE_HTML);
    });

    for (const method of CLOSERS) {
        test(`${method} waits for a late drawer without a trigger`, async ({ page }) => {
            const root = page.getByRole('dialog', { includeHidden: true });
            const drawer = new Drawer(root, { overlay: page.locator('#backdrop') });

            await page.getByRole('button', { name: 'Show' }).click();
            await drawer[method]();

            // The delayed opening has happened, so a close that ran too early cannot pass.
            await expect(page.locator('body')).toHaveAttribute('data-shown', 'true');
            await expect(root).toBeHidden();
        });

        test(`${method} fails when a drawer without a trigger never opens`, async ({ page }) => {
            const drawer = new Drawer(page.getByRole('dialog'), {
                overlay: page.locator('#backdrop'),
            });

            await expect(drawer[method]()).rejects.toThrow('Drawer is not open');
            await expect(page.locator('body')).not.toHaveAttribute('data-escaped', 'true');
        });

        test(`${method} does nothing when a drawer with a trigger is closed`, async ({ page }) => {
            const drawer = new Drawer(page.getByRole('dialog'), {
                trigger: 'Show',
                closeButton: 'Close',
                overlay: page.locator('#backdrop'),
            });

            await drawer[method]();

            await expect(page.locator('body')).not.toHaveAttribute('data-escaped', 'true');
            await drawer.expectClosed();
        });
    }

    test('works from the root alone and takes resolver parts', async ({ page }) => {
        const root = page.getByRole('dialog');
        const bare = new Drawer(root);
        const drawer = new Drawer(root, { body: (panel) => panel.getByRole('button') });

        // @ts-expect-error a drawer made from its root alone has no element names
        const element: keyof typeof bare.elements = 'hint';
        expect(bare.elements).not.toHaveProperty(element);
        await page.getByRole('button', { name: 'Show' }).click();
        await bare.close();
        expect(drawer.locators.body).toBeDefined();
    });
});

const SLIDING_HTML = `
<style>aside { position: fixed; top: 0; bottom: 0; left: 0; width: 200px; transform: translateX(-100%); transition: transform .3s; }
aside.shown { transform: none; }</style>
<button style="position: fixed; right: 0" onclick="document.querySelector('aside').classList.toggle('shown')">Menu</button>
<aside aria-label="Side"><button onclick="document.querySelector('aside').classList.remove('shown')">Close</button></aside>`;

test.describe('drawer that slides off screen', () => {
    test('opens, closes and toggles by viewport position', async ({ page }) => {
        await page.setContent(SLIDING_HTML);
        const panel = page.getByRole('complementary');
        const drawer = new Drawer(panel, { trigger: 'Menu', closeButton: 'Close' });

        expect(await drawer.isOpen()).toBe(false);
        await drawer.expectClosed();
        await expect(drawer.expectOpen({ timeout: 200 })).rejects.toThrow();
        await drawer.open();
        await expect(panel).toHaveClass('shown');
        await drawer.close();
        await expect(panel).not.toBeInViewport({ timeout: 1 });
        await drawer.toggle();
        expect(await drawer.isOpen()).toBe(true);
        await drawer.toggle();
        await expect(panel).not.toBeInViewport({ timeout: 1 });
    });

    test('toggle waits for a late change', async ({ page }) => {
        await page.setContent(`<button onclick="setTimeout(() => { document.querySelector('nav').hidden = false; }, 300)">Menu</button>
            <nav hidden>Links</nav>`);
        const drawer = new Drawer(page.locator('nav'), { trigger: 'Menu' });

        await drawer.toggle();
        expect(await drawer.isOpen()).toBe(true);
    });

    test('counts a panel that is removed while it is read as closed', async ({ page }) => {
        await page.setContent('<section role="dialog" aria-label="Menu">Menu</section>');
        const root = page.getByRole('dialog');
        const isVisible = root.isVisible.bind(root);
        root.isVisible = async () => {
            const wasVisible = await isVisible();
            await page.evaluate(`document.querySelector('section')?.remove()`);
            return wasVisible;
        };
        await new Drawer(root).expectClosed({ timeout: 2000 });
    });

    test('a drawer without a trigger is not open while off screen', async ({ page }) => {
        await page.setContent(SLIDING_HTML);
        const drawer = new Drawer(page.getByRole('complementary'), { closeButton: 'Close' });

        await expect(drawer.close()).rejects.toThrow('Drawer is not open');
    });
});
