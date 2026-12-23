import type { Locator } from '@playwright/test';
import {
    Breadcrumb,
    checkbox,
    definePage,
    link,
    Menu,
    Table,
    textInput,
    button,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { TARGETS } from '../harness/manifest/index.ts';
import { servedPath } from '../harness/server.ts';

const sitePath = (page: string): string => servedPath(TARGETS.adminlte, `dist/${page}.html`);

/** A Bootstrap 5 sign-in form whose labels are only for screen readers. */
class SignInPage extends definePage({
    path: sitePath('examples/login'),
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            remember: checkbox('Remember Me'),
            submit: button('Sign In'),
        },
        links: { forgotten: link('I forgot my password') },
    },
}) {}

/** The theme menu that every page of the site has: a Bootstrap dropdown, with no menu roles. */
const THEME = {
    trigger: (root: Locator) => root.locator('#bd-theme'),
    menu: (root: Locator) => root.locator('.dropdown-menu[aria-labelledby="bd-theme"]'),
    items: {
        light: (menu: Locator) => menu.getByRole('button', { name: 'Light' }),
        dark: (menu: Locator) => menu.getByRole('button', { name: 'Dark' }),
    },
} as const;

/** A mailbox: a crowded page with a side menu of links and a list that is not a table. */
class InboxPage extends definePage({
    path: sitePath('mailbox/inbox'),
    sections: {
        trail: (root) => new Breadcrumb(root.getByRole('navigation', { name: 'breadcrumb' })),
        theme: (root) => new Menu(root.locator('body'), THEME),
        messages: {
            github: checkbox('Select message from GitHub'),
            rows: (root) => root.locator('.list-group > li'),
        },
    },
}) {}

/** A table that a script draws from `div`s with roles, one page at a time. */
class UsersPage extends definePage({
    path: sitePath('tables/data'),
    sections: {
        users: (root) =>
            new Table(root.locator('#users-table'), {
                columns: { name: 'Name', email: 'Email', role: 'Role' },
            }),
    },
}) {}

test.describe('AdminLTE', () => {
    test('a sign-in form with hidden labels', async ({ web }) => {
        const { form, links } = await web.open(SignInPage);

        await form.email.fill('ada@example.com');
        await form.password.fill('not a real password');
        await form.remember.check();
        await form.email.expectValue('ada@example.com');
        await form.remember.expectChecked();
        await form.submit.expectEnabled();
        await links.forgotten.expectVisible();
    });

    test('a crowded page with a breadcrumb, a dropdown and a list', async ({ web, page }) => {
        const { trail, theme, messages } = await web.open(InboxPage);

        await trail.expectCurrent('Inbox');
        await messages.rows.expectCount(8);
        await messages.github.check();
        await messages.github.expectChecked();
        await theme.select('dark');
        await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
    });

    test('a table made of divs sorts and reads its cells', async ({ web }) => {
        const { users } = await web.open(UsersPage);

        await users.expectRowCount(10);
        await users.sortBy('name', 'ascending');
        await users.expectSortedBy('name', 'ascending');
        const names = await users.columnTexts('name');
        expect(names).toHaveLength(10);
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });
});
