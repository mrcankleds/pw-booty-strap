// The runtime of generated UI tests. Most tests here plant a fault in a small site, and check that the
// right step finds it and says what to do.

import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Page } from '@playwright/test';
import { keepRunningSettings } from '../../../src/lib/settings/index.ts';
import {
    definePage,
    Dialog,
    expect,
    PageTests,
    test,
    textInput,
    type TPageSettings,
} from '../../../src/pom/index.ts';
import { USERS_API } from '../../api/.generated/users/index.ts';

// Some tests wait for what never appears, so they run side by side.
test.describe.configure({ mode: 'parallel' });

const SITE = 'https://site.test';

class UsersPage extends definePage({
    path: `${SITE}/users`,
    api: USERS_API,
    endpoint: '/users',
    sections: {
        list: {
            search: textInput('Search'),
            rows: (root) => root.getByRole('listitem'),
            error: (root) => root.getByRole('alert'),
        },
        help: (root) => new Dialog(root.getByRole('dialog'), { closeButton: 'Close' }),
    },
}) {}

/** What `page-data.ts` would say about it. */
const SETTINGS = { hiddenAtFirst: ['list.error', 'help'], whenApiFails: 'list.error' } as const;

/** What the users page is made of, each piece replaceable with a faulty one. */
interface ISite {
    /** The search field. */
    readonly search?: string;
    /** What the page does when its request fails. */
    readonly onError?: string;
    /** More script. */
    readonly script?: string;
    /** Whether the page asks its API for the users, or has them already. */
    readonly asksApi?: boolean;
    /** The status of the page itself. */
    readonly status?: number;
}

/** Serves the site. */
async function serve(page: Page, site: ISite = {}): Promise<void> {
    const {
        search = '<label>Search <input></label>',
        onError = "document.querySelector('[role=alert]').hidden = false",
        script = '',
        asksApi = true,
        status = 200,
    } = site;
    const load = `
        const response = await fetch('/api/users');
        if (!response.ok) { ${onError}; return; }
        for (const { name } of await response.json()) {
            const item = document.createElement('li');
            item.textContent = name;
            document.querySelector('ul').append(item);
        }`;
    await page.route(`${SITE}/**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/users') {
            await route.fulfill({ json: [{ name: 'Ada-0a1b2c3d' }] });
            return;
        }
        const body = `<!doctype html><html lang="en"><title>Users</title><h1>Users</h1>${search}
            <ul>${asksApi ? '' : '<li>Ada</li>'}</ul><p role="alert" hidden>Could not load</p>
            <script>${asksApi ? `(async () => {${load}})();` : ''} ${script}</script></html>`;
        await route.fulfill({ status, contentType: 'text/html', body });
    });
}

/** The message of a step that fails. */
async function messageOf(step: Promise<unknown>): Promise<string> {
    const error: unknown = await step.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    return error instanceof Error ? error.message : '';
}

const PAGE = new PageTests('UsersPage', UsersPage, SETTINGS);

test('a page that works passes every step', async ({ page, web }) => {
    await serve(page);

    const users = await PAGE.open({ web });

    await PAGE.expectRecord(users, { id: 7, name: 'Ada-0a1b2c3d' });
});

test('a missing part does not stop a soft test, which still fails', async ({ page, web }) => {
    await serve(page, { search: '<input>' });

    const message = await messageOf(PAGE.open({ web }, { soft: true }));

    expect(message).toBe('');
    expect(test.info().errors).toHaveLength(1);
    expect(test.info().errors[0]?.message).toContain('"list.search"');
    // Only now, so that a wrong answer above is not taken for the failure that belongs here.
    test.fail();
});

test('a missing part is named, with what to do if it only appears later', async ({ page, web }) => {
    await serve(page, { search: '' });

    const message = await messageOf(PAGE.open({ web }));

    expect(message).toContain('add it to `hiddenAtFirst` of UsersPage in page-data.ts');
    expect(message).toContain('it may have lost its label or been renamed');
    expect(message).toContain('"list.search"');
    expect(message).not.toContain('"list.rows"');
});

test('an error that the page throws fails the test', async ({ page, web }) => {
    await serve(page, { script: "throw new Error('basket is undefined');" });

    const message = await messageOf(PAGE.open({ web }));

    expect(message).toContain('UsersPage should throw no errors');
    expect(message).toContain('basket is undefined');
});

test('an error page fails the test with its status', async ({ page, web }) => {
    await serve(page, { status: 503 });

    expect(await messageOf(PAGE.open({ web }))).toContain('UsersPage answered 503');
});

for (const [how, script] of [
    ['a redirect', "if (location.pathname === '/users') location.href = '/login?token=secret';"],
    ['a client-side route', "history.replaceState({}, '', '/login?token=secret');"],
] as const) {
    test(`${how} to the login page says to set an identity, without the query`, async ({
        page,
        web,
    }) => {
        await serve(page, { script });

        const message = await messageOf(PAGE.open({ web }));

        expect(message).toContain('UsersPage sent the visitor from /users to /login.');
        expect(message).toContain('set `identity` for it in page-data.ts');
        expect(message).not.toContain('secret');
    });
}

for (const address of ['/users/', '/users?page=1', '/users#top']) {
    test(`${address} is still the same page`, async ({ page, web }) => {
        await serve(page, { script: `history.replaceState({}, '', '${address}');` });

        const users = await PAGE.open({ web });

        expect(users.page.url()).toBe(`${SITE}${address}`);
    });
}

test.describe('a site whose address has a path', () => {
    test.use({ baseURL: `${SITE}/app/` });

    /** A page below the address of the site, two folders deep. */
    class AdminUsersPage extends definePage({ path: './admin/users' }) {}

    test('opens the pages below it', async ({ page, web }) => {
        await serve(page);
        await new PageTests('AdminUsersPage', AdminUsersPage).open({ web });
        expect(page.url()).toBe(`${SITE}/app/admin/users`);
    });

    test('may have a page whose goto() visits another one first', async ({ page, web }) => {
        class SignedInPage extends AdminUsersPage {
            public override async goto(): Promise<this> {
                await this.page.goto('./admin/login');
                await this.page.goto('./admin/users');
                return this;
            }
        }
        class ShallowPage extends definePage({ path: './users' }) {
            public override async goto(): Promise<this> {
                await this.page.goto('./login');
                return super.goto();
            }
        }
        // Firefox reports a request that the next page cuts off as an error.
        await serve(page, { asksApi: false });
        await new PageTests('ShallowPage', ShallowPage).open({ web });
        expect(page.url()).toBe(`${SITE}/app/users`);
        // How deep the first page is does not matter.
        await new PageTests('SignedInPage', SignedInPage).open({ web });
        expect(page.url()).toBe(`${SITE}/app/admin/users`);
    });

    test('still notices a redirect', async ({ page, web }) => {
        await serve(page, { script: "history.replaceState({}, '', '/app/login');" });
        class HomePage extends definePage({ path: './' }) {}
        for (const [pageClass, from] of [
            [AdminUsersPage, './admin/users'],
            [HomePage, '/app/'],
        ] as const) {
            const opened = new PageTests('SomePage', pageClass).open({ web });
            expect(await messageOf(opened)).toContain(`from ${from} to /app/login`);
        }
    });
});

test('a route in the fragment counts as part of the address', async ({ page, web }) => {
    class HashPage extends definePage({ path: `${SITE}/users#/list` }) {}
    await serve(page, { script: "if (location.hash === '#/list') location.hash = '#/login';" });

    const message = await messageOf(new PageTests('HashPage', HashPage).open({ web }));

    expect(message).toContain('from /users#/list to /users#/login');
});

test('a record that never appears fails, and says when to use findRecord', async ({
    page,
    web,
}) => {
    await serve(page);

    const users = await PAGE.open({ web });
    const message = await messageOf(PAGE.expectRecord(users, { name: 'Grace-ffffffff' }));

    expect(message).toContain('UsersPage should show the new record');
    expect(message).toContain('set `findRecord` of UsersPage in page-data.ts');
});

test('findRecord finds a record in its own way', async ({ page, web }) => {
    await serve(page);
    const tests = new PageTests('UsersPage', UsersPage, {
        ...SETTINGS,
        findRecord: (users: UsersPage, { id }: { id: number }) =>
            users.list.rows.locator.nth(id - 1),
    });

    const users = await tests.open({ web });

    await tests.expectRecord(users, { id: 1 });
});

test('a page that reports a failing API passes', async ({ page, web }) => {
    await serve(page);

    const users = await PAGE.openWithFailingApi({ web });

    await PAGE.expectFailureShown(users);
    await expect(users.list.rows.locator).toHaveCount(0);
});

test('a page that swallows the failure of its API fails', async ({ page, web }) => {
    test.slow();
    await serve(page, { onError: '' });

    const users = await PAGE.openWithFailingApi({ web });
    const message = await messageOf(PAGE.expectFailureShown(users));

    expect(message).toContain('UsersPage should show "list.error" when its API fails');
});

/** What the lists page is made of. */
interface IListsSite {
    /** What the API answers. */
    readonly answer: unknown;
    /** What the page does with an empty list. */
    readonly onEmpty?: string;
    /** Whether the page asks its API. */
    readonly asksApi?: boolean;
    /** How long after loading it asks, in milliseconds. */
    readonly asksAfter?: number;
}

/** Runs a check against a real server, because the test lets the page's own request through to it. */
async function onServer(
    site: IListsSite,
    check: (tests: PageTests<UsersPage>) => Promise<void>,
    settings: object = { ...SETTINGS, whenEmpty: 'help' },
): Promise<void> {
    const { answer, onEmpty = "show('dialog')", asksApi = true, asksAfter = 0 } = site;
    const ask = `fetch('/api/users').then((r) => r.json()).then((users) => { if (users.length === 0) { ${onEmpty}; } });`;
    const server = createServer((request, response) => {
        const isApi = request.url === '/api/users';
        response.writeHead(200, { 'content-type': isApi ? 'application/json' : 'text/html' });
        response.end(
            isApi
                ? JSON.stringify(answer)
                : `<!doctype html><title>Users</title><label>Search <input></label><ul></ul>
                   <p role="alert" hidden>Could not load</p><p role="dialog" hidden>Nobody here</p>
                   <script>
                   const show = (role) => { document.querySelector('[role=' + role + ']').hidden = false; };
                   ${asksApi ? (asksAfter === 0 ? ask : `setTimeout(() => { ${ask} }, ${String(asksAfter)});`) : ''}
                   </script>`,
        );
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    const port = typeof address === 'object' ? address?.port : undefined;
    class ServedPage extends UsersPage {
        public override readonly path = `http://127.0.0.1:${String(port)}/users`;
    }
    try {
        await check(new PageTests('UsersPage', ServedPage, settings));
    } finally {
        server.closeAllConnections();
        server.close();
    }
}

const ADA = { id: 1, name: 'Ada' };

test('a page that says that its list is empty passes', async ({ web }) => {
    await onServer({ answer: [ADA] }, async (tests) => {
        await tests.expectEmptyShown(await tests.openWithEmptyApi({ web }));
    });
});

for (const [what, onEmpty, expected] of [
    ['stays blank', '', 'UsersPage should show "help" when there is nothing to show'],
    [
        'says that its API failed',
        "show('dialog'); show('alert')",
        'should not show "list.error" when its list is empty',
    ],
    ['throws', "show('dialog'); users[0].name", 'UsersPage should throw no errors'],
] as const) {
    test(`a page that ${what} when its list is empty fails`, async ({ web }) => {
        test.slow();
        await onServer({ answer: [ADA], onEmpty }, async (tests) => {
            const users = await tests.openWithEmptyApi({ web });

            expect(await messageOf(tests.expectEmptyShown(users))).toContain(expected);
        });
    });
}

for (const [why, site, settings, reason] of [
    ['nothing names the part', { answer: [ADA] }, {}, "whenEmpty: '…'"],
    [
        'the server built the page',
        { answer: [ADA], asksApi: false },
        undefined,
        'The browser never asked for /users',
    ],
    ['the answer has no list', { answer: {} }, undefined, 'held no list'],
] as const) {
    test(`the test of an empty page is skipped when ${why}`, async ({ web }) => {
        await onServer(
            site,
            async (tests) => {
                expect(await messageOf(tests.openWithEmptyApi({ web }))).toContain(reason);
            },
            settings,
        );
        // Skipping marked this test as skipped too.
        test.info().expectedStatus = 'passed';
    });
}

test('the Lighthouse settings of a page are handed on, and `false` skips its test', () => {
    const tests = (settings: TPageSettings<UsersPage, typeof test>) =>
        new PageTests('UsersPage', UsersPage, settings);

    expect(tests({}).lighthouseOptions()).toEqual({});
    expect(tests({ lighthouse: { mobile: { seo: false } } }).lighthouseOptions()).toEqual({
        mobile: { seo: false },
    });
    expect(() => tests({ lighthouse: false }).lighthouseOptions()).toThrow(
        'page-data.ts turns Lighthouse off for UsersPage.',
    );
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});

test('the title of a Lighthouse test names the scores of the config and of the page', () => {
    const needed = (
        lighthouseOptions: readonly object[],
        settings: TPageSettings<UsersPage, typeof test> = {},
    ) => {
        keepRunningSettings({ lighthouseOptions });
        return new PageTests('UsersPage', UsersPage, settings).scoresNeeded('mobile');
    };

    expect(needed([{}])).toBe(' (performance 50, best practices 80, SEO 80)');
    expect(
        needed([{ mobile: { performance: 70 } }], { lighthouse: { mobile: { seo: false } } }),
    ).toBe(' (performance 70, best practices 80)');
    // Projects that agree have one answer.
    expect(needed([{ mobile: { seo: 90 } }, { mobile: { seo: 90 } }])).toContain('SEO 90');
    expect(needed([{ mobile: { seo: 90 } }, { mobile: { seo: 70 } }])).toBe('');
    expect(needed([])).toBe('');
    expect(needed([{}], { lighthouse: false })).toBe('');
    keepRunningSettings({});
});

test('fits on a small screen (320 pixels wide)', () => {
    const tests = (skip: Readonly<Record<string, string>>) =>
        new PageTests('UsersPage', UsersPage, { skip });

    tests({ 'fits on a small': 'Another test' }).skipListed();
    for (const title of ['fits on a small screen', 'fits on a small screen (320 pixels wide)']) {
        expect(() => {
            tests({ [title]: 'Known bug 123' }).skipListed();
        }).toThrow('Known bug 123');
    }
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});

test('open replaces how the page is opened, and may end at another address', async ({
    page,
    web,
}) => {
    await serve(page);
    const settings: TPageSettings<UsersPage, typeof test> = {
        ...SETTINGS,
        open: async (fixtures) => {
            await fixtures.web.page.goto(`${SITE}/teams/4/users`);
            return fixtures.web.create(UsersPage);
        },
    };
    const tests = new PageTests('UsersPage', UsersPage, settings);

    await tests.open({ web });

    expect(page.url()).toBe(`${SITE}/teams/4/users`);
});

for (const [step, settings] of [
    ['openWithFailingApi', { whenApiFails: 'list.gone' }],
    ['openWithEmptyApi', { whenEmpty: 'list.gone' }],
] as const) {
    test(`${step} says to generate again when its part is gone`, async ({ web }) => {
        // Without a request, this could be skipped for the wrong reason.
        await onServer(
            { answer: [ADA], asksApi: false },
            async (tests) => {
                const message = await messageOf(tests[step]({ web }));
                // A skip would hide that the message is wrong.
                test.info().expectedStatus = 'passed';
                expect(message).toContain(
                    'UsersPage has no part "list.gone". If it was renamed, run `pw-booty-strap generate-ui` again.',
                );
            },
            settings,
        );
    });
}

for (const [step, settings] of [
    ['openWithFailingApi', { whenApiFails: 'list.search' }],
    ['openWithEmptyApi', { whenEmpty: 'list.search' }],
] as const) {
    test(`${step} waits for a request that comes after its part is visible`, async ({ web }) => {
        await onServer(
            { answer: [ADA], asksAfter: 300 },
            async (tests) => {
                const message = await messageOf(tests[step]({ web }));
                // A skip would hide that the request was only late.
                test.info().expectedStatus = 'passed';
                expect(message).toBe('');
            },
            settings,
        );
    });
}

test('tags hold the layer, the origin and those of the page', () => {
    const tests = new PageTests('UsersPage', UsersPage, { tags: ['@people', '@smoke'] });

    expect(tests.tags()).toEqual(['@ui', '@generated', '@people', '@smoke']);
});

test('use gives the identity only when there is one', () => {
    const courier = new PageTests('UsersPage', UsersPage, { identity: { ui: 'courier' } });

    expect(courier.use()).toEqual({ identity: { ui: 'courier' } });
    expect(PAGE.use()).toEqual({});
});
