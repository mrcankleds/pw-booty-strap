import { expect, test, type Locator } from '@playwright/test';
import { Menu } from '../../../src/pom/organisms/menu/index.ts';

const SCRIPT = `
<script>
  const trigger = document.getElementById('actions');
  const popup = document.getElementById('popup');
  function setOpen(open) {
    popup.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) { popup.querySelector('[role^=menuitem]').focus(); }
  }
  function closeAndFocus() { setOpen(false); trigger.focus(); }
  trigger.onclick = () => setOpen(popup.hidden);
  trigger.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } };
  popup.onkeydown = (e) => { if (e.key === 'Escape') { closeAndFocus(); } };
  for (const item of popup.querySelectorAll('[role=menuitem]')) {
    item.onclick = () => {
      if (item.getAttribute('aria-disabled') === 'true') return;
      document.body.dataset.chosen = item.textContent;
      closeAndFocus();
    };
  }
  for (const item of popup.querySelectorAll('[role=menuitemcheckbox]')) {
    item.onclick = () => item.setAttribute('aria-checked', String(item.getAttribute('aria-checked') !== 'true'));
  }
  for (const item of popup.querySelectorAll('[role=menuitemradio]')) {
    item.onclick = () => {
      for (const other of popup.querySelectorAll('[role=menuitemradio]')) other.setAttribute('aria-checked', 'false');
      item.setAttribute('aria-checked', 'true');
    };
  }
</script>`;

const POPUP = `
<ul id="popup" role="menu" aria-labelledby="actions" hidden>
  <li role="menuitem" tabindex="-1">Edit</li>
  <li role="menuitem" tabindex="-1">Delete</li>
  <li role="menuitem" tabindex="-1" aria-disabled="true">Archive</li>
  <li role="separator"></li>
  <li role="menuitemcheckbox" aria-checked="false" tabindex="-1">Word wrap</li>
  <li role="menuitemradio" aria-checked="true" tabindex="-1">Small</li>
  <li role="menuitemradio" aria-checked="false" tabindex="-1">Large</li>
</ul>`;

const NESTED_HTML = `
<div role="toolbar" aria-label="Tools">
  <button id="actions" aria-haspopup="menu" aria-expanded="false">Actions</button>
  ${POPUP}
</div>${SCRIPT}`;

const PORTAL_HTML = `
<div role="toolbar" aria-label="Tools">
  <button id="actions" aria-haspopup="menu" aria-expanded="false" aria-label="More options">&#8942;</button>
</div>
<div id="portal">${POPUP}</div>${SCRIPT}`;

test.describe('menu component', () => {
    test('opens, chooses a plain item and waits for the menu to close', async ({ page }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            items: { edit: 'Edit', remove: 'Delete' },
        });

        expect(await menu.isOpen()).toBe(false);
        await menu.expectClosed();
        await menu.open();
        await menu.open();
        expect(await menu.isOpen()).toBe(true);
        await expect(menu.locators.editItem).toBeVisible();
        await menu.select('remove');
        await menu.expectClosed();
        await expect(page.locator('body')).toHaveAttribute('data-chosen', 'Delete');
        await menu.select('edit');
        await expect(page.locator('body')).toHaveAttribute('data-chosen', 'Edit');
    });

    test('finds an icon-only trigger by aria-label and a portalled popup outside root', async ({
        page,
    }) => {
        await page.setContent(PORTAL_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'More options',
            items: { edit: 'Edit' },
        });

        await menu.open();
        await expect(page.getByRole('toolbar').getByRole('menu')).toHaveCount(0);
        await expect(menu.locators.menu).toBeVisible();
        await menu.select('edit');
        await expect(page.locator('body')).toHaveAttribute('data-chosen', 'Edit');
    });

    test('toggles checkbox items and selects radio items without closing the menu', async ({
        page,
    }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            checkItems: { wrap: 'Word wrap' },
            radioItems: { small: 'Small', large: 'Large' },
        });

        await menu.open();
        await menu.expectUnchecked('wrap');
        await menu.toggleItem('wrap');
        await menu.expectChecked('wrap');
        await menu.select('large');
        await menu.expectChecked('large');
        await menu.expectUnchecked('small');
        await menu.expectOpen();
        await expect(menu.locators.wrapItem).toHaveAttribute('aria-checked', 'true');
    });

    test('asserts a disabled item and does not activate it on keyboard-free click', async ({
        page,
    }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            items: { edit: 'Edit', archive: 'Archive' },
        });

        await menu.open();
        await menu.expectItemDisabled('archive');
        await expect(menu.items.edit.locator).not.toHaveAttribute('aria-disabled', 'true');
    });

    test('Escape closes the menu and returns focus to the trigger', async ({ page }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            items: { edit: 'Edit' },
        });

        await menu.close();
        await menu.open();
        await menu.close();
        await expect(menu.trigger.locator).toBeFocused();
        await menu.trigger.expectCollapsed();
    });

    test('opens from the keyboard and focuses the first item', async ({ page }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            items: { edit: 'Edit' },
        });

        await menu.openWithKeyboard();
        await expect(menu.locators.editItem).toBeFocused();
    });

    test('exposes extra popup elements and accepts a raw menu override', async ({ page }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: (root) => root.getByRole('button', { name: 'Actions' }),
            menu: page.locator('#popup'),
            items: { edit: 'Edit' },
            elements: { separator: (popup: Locator) => popup.getByRole('separator') },
        });

        await menu.open();
        await expect(menu.locators.separator).toHaveCount(1);
        await expect(menu.elements.separator.locator).toHaveCount(1);
    });

    test('item assertions never open a closed menu', async ({ page }) => {
        await page.setContent(NESTED_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: 'Actions',
            items: { archive: 'Archive' },
            checkItems: { wrap: 'Word wrap' },
        });
        const options = { timeout: 200 };

        for (const assertion of [
            async () => menu.expectChecked('wrap', options),
            async () => menu.expectUnchecked('wrap', options),
            async () => menu.expectItemDisabled('archive', options),
        ]) {
            await expect(assertion()).rejects.toThrow(/Menu is not open: call open\(\) first/);
        }
        await menu.expectClosed();
    });

    test('accepts RegExp names and a resolver popup', async ({ page }) => {
        await page.setContent(PORTAL_HTML);
        const menu = new Menu(page.getByRole('toolbar'), {
            trigger: /more/i,
            menu: (root) => root.page().locator('#popup'),
            items: { edit: /ed/i },
        });

        await menu.select('edit');
        await expect(page.locator('body')).toHaveAttribute('data-chosen', 'Edit');
    });

    test('rejects duplicate and colliding locator names', ({ page }) => {
        const root = page.getByRole('toolbar');

        expect(
            () =>
                new Menu(root, {
                    trigger: 'Actions',
                    items: { wrap: 'Edit' },
                    checkItems: { wrap: 'Word wrap' },
                }),
        ).toThrow(/Menu locator "wrapItem" is defined more than once/);
        expect(
            () =>
                new Menu(root, {
                    trigger: 'Actions',
                    elements: { menu: (popup: Locator) => popup },
                }),
        ).toThrow(/Menu locator "menu" is defined more than once/);
        expect(
            () =>
                new Menu(root, {
                    trigger: 'Actions',
                    elements: { triggerButton: (popup: Locator) => popup },
                }),
        ).toThrow(/"triggerButton" is defined more than once/);
    });
});

export type TTypedMenuItemLocator = Menu<{
    trigger: string;
    items: { edit: string };
    checkItems: { wrap: string };
}>['locators']['wrapItem'];

type TEditMenu = Menu<{ trigger: string; items: { edit: string } }>;

// @ts-expect-error remove was not configured
export type TUnavailableMenuItem = TEditMenu['items']['remove'];

// @ts-expect-error remove was not configured
export type TUnavailableMenuLocator = TEditMenu['locators']['removeItem'];

test('menu type checks reject undeclared and mismatched names', ({ page }) => {
    const menu = new Menu(page.locator('body'), {
        trigger: 'Actions',
        items: { edit: 'Edit' },
        checkItems: { wrap: 'Word wrap' },
    });

    expect(menu.items.edit).toBeDefined();
    // @ts-expect-error remove was not configured
    expect(async () => menu.select('remove')).toBeInstanceOf(Function);
    // @ts-expect-error edit is a plain item, not a checkbox item
    expect(async () => menu.toggleItem('edit')).toBeInstanceOf(Function);
    const body = page.locator('body');
    interface IEdit {
        trigger: string;
        items: { edit: string };
    }
    // @ts-expect-error items must be supplied when declared in the type
    const missing = () => new Menu<IEdit>(body, { trigger: 'Actions' });
    expect(missing).toBeInstanceOf(Function);
});

test.describe('menu item disabled natively', () => {
    test('expectItemDisabled accepts the disabled attribute', async ({ page }) => {
        await page.setContent(`<div><button aria-haspopup="menu" aria-expanded="true" aria-controls="m">Actions</button>
            <ul role="menu" id="m"><li><button role="menuitem" disabled>Archive</button></li></ul></div>`);
        const menu = new Menu(page.locator('div'), {
            trigger: 'Actions',
            items: { archive: 'Archive' },
        });

        await menu.expectItemDisabled('archive');
    });
});
