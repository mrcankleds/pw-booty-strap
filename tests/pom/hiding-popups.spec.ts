// Popups of common libraries, whose markup differs from the W3C examples in ways that broke components.

import { expect, test } from '@playwright/test';
import { Combobox } from '../../src/pom/molecules/combobox/index.ts';
import { CustomSelect } from '../../src/pom/molecules/select/index.ts';
import { Menu } from '../../src/pom/organisms/menu/index.ts';

/**
 * Builds a page like those of MUI and Radix: while the popup is open, everything outside it is hidden
 * from assistive technology.
 *
 * @param control - The control that opens the popup, with the id `control`.
 * @param popup - The popup, with the id `popup`.
 * @param closed - What `aria-expanded` is while it is closed. MUI's documented menu leaves it out.
 */
function hidingPage(control: string, popup: string, closed: 'false' | undefined): string {
    return `<main id="app">${control}</main>${popup}<script>
        const app = document.getElementById('app');
        const control = document.getElementById('control');
        const popup = document.getElementById('popup');
        const closed = ${closed === undefined ? 'undefined' : `'${closed}'`};
        function setOpen(open) {
            popup.hidden = !open;
            if (open) { app.setAttribute('aria-hidden', 'true'); } else { app.removeAttribute('aria-hidden'); }
            if (open) { control.setAttribute('aria-expanded', 'true'); }
            else if (closed === undefined) { control.removeAttribute('aria-expanded'); }
            else { control.setAttribute('aria-expanded', closed); }
            if (!open) { control.focus(); }
        }
        control.onclick = () => setOpen(true);
        for (const item of popup.querySelectorAll('li')) {
            item.onclick = () => {
                if (control.getAttribute('role') === 'combobox') { control.textContent = item.textContent; }
                setOpen(false);
            };
        }
        document.onkeydown = (event) => { if (event.key === 'Escape') { setOpen(false); } };
        setOpen(false);
    </script>`;
}

const LISTBOX =
    '<ul id="popup" role="listbox"><li role="option">Ten</li><li role="option">Twenty</li></ul>';
const SELECT = '<div id="control" role="combobox" tabindex="0" aria-label="Age">Ten</div>';
const MENU = '<ul id="popup" role="menu"><li role="menuitem">Log out</li></ul>';
const BUTTON = '<button id="control" aria-haspopup="menu">Dashboard</button>';

test.use({ actionTimeout: 2000 });

for (const closed of ['false', undefined] as const) {
    test.describe(`a popup that hides the page, aria-expanded ${String(closed)} when closed`, () => {
        test('a custom select opens, chooses and closes', async ({ page }) => {
            await page.setContent(hidingPage(SELECT, LISTBOX, closed));
            const age = new CustomSelect(page.getByRole('main'), { options: { twenty: 'Twenty' } });

            expect(await age.isOpen()).toBe(false);
            await age.open();
            expect(await age.isOpen()).toBe(true);
            await age.open();
            await age.close();
            await age.select('twenty');
            await age.expectSelected('twenty');
        });

        test('a menu opens, chooses and closes', async ({ page }) => {
            await page.setContent(hidingPage(BUTTON, MENU, closed));
            const menu = new Menu(page.getByRole('main'), {
                trigger: 'Dashboard',
                items: { logOut: 'Log out' },
            });

            await menu.open();
            await menu.close();
            await menu.select('logOut');
            await menu.expectClosed();
        });
    });
}

test('a visible control that is not marked as expanded still fails', async ({ page }) => {
    await page.setContent(`<main>${BUTTON}</main>${MENU}`);
    const menu = new Menu(page.getByRole('main'), { trigger: 'Dashboard' });

    await expect(menu.expectOpen({ timeout: 200 })).rejects.toThrow('aria-expanded="true"');
});

test('several matching controls are reported, not guessed at', async ({ page }) => {
    await page.setContent(`<main>${BUTTON}${BUTTON}</main>`);
    const menu = new Menu(page.getByRole('main'), { trigger: 'Dashboard' });

    await expect(menu.isOpen()).rejects.toThrow('strict mode violation');
});

test('the root can be the control itself', async ({ page }) => {
    await page.setContent(hidingPage(SELECT, LISTBOX, 'false'));
    const age = new CustomSelect(page.getByRole('combobox', { name: 'Age' }), {
        options: { twenty: 'Twenty' },
    });
    await age.select('twenty');
    await age.expectSelected('twenty');

    await page.setContent('<input role="combobox" aria-label="City" aria-expanded="false" />');
    const city = new Combobox(page.getByRole('combobox', { name: 'City' }));
    await city.type('Par');
    await city.expectValue('Par');
});
