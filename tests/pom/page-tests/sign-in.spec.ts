// The generated test that a page needs a sign-in, and what `generate-ui` finds out about one. The site
// here closes its pages in every way that a real one may, and none of them is known to the test.

import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { Locator, Page } from '@playwright/test';
import { removeFolder } from '../../../src/lib/testing/remove-folder.ts';
import {
    definePage,
    expect,
    PageReader,
    PageTests,
    test,
    type IAnyPageSettings,
    type IPageTestFixtures,
    type TPageData,
    type TPageSettings,
} from '../../../src/pom/index.ts';

// Some tests wait for a part that never appears, so they run side by side.
test.describe.configure({ mode: 'parallel' });

const HTML = { 'content-type': 'text/html' };
const TITLE = '<!doctype html><title>Shop</title><h1>Shop</h1>';
const SECRET = '<p role="status">Your orders</p>';
const LOGIN_FORM = '<form><label>Password <input type="password"></label></form>';

/** A script that shows the orders to somebody whose login is in the local storage. */
const SCRIPT = `<main></main><script>
    if (localStorage.getItem('login') === 'yes') {
        document.querySelector('main').innerHTML = '${SECRET}';
    }
</script>`;

/** What the site shows at each path, to somebody with and without a sign-in. */
const SITE: Partial<
    Record<
        string,
        (response: ServerResponse, isSignedIn: boolean, request: IncomingMessage) => void
    >
> = {
    '/login': (response) => response.writeHead(200, HTML).end(TITLE + LOGIN_FORM),
    '/open': (response) => response.writeHead(200, HTML).end(TITLE + SECRET),
    '/redirect': (response, isSignedIn) =>
        isSignedIn
            ? response.writeHead(200, HTML).end(TITLE + SECRET)
            : response.writeHead(302, { location: '/login' }).end(),
    '/401': (response, isSignedIn) =>
        response.writeHead(isSignedIn ? 200 : 401, HTML).end(TITLE + (isSignedIn ? SECRET : '')),
    '/404': (response, isSignedIn) =>
        response.writeHead(isSignedIn ? 200 : 404, HTML).end(TITLE + (isSignedIn ? SECRET : '')),
    '/breaks': (response, isSignedIn) =>
        response.writeHead(isSignedIn ? 200 : 500, HTML).end(TITLE + (isSignedIn ? SECRET : '')),
    // Asks its API who the visitor is, and only then sends them away.
    '/script': (response) =>
        response.writeHead(200, HTML).end(`${TITLE}<main></main><script>
            fetch('/me').then(async (answer) => {
                if (!answer.ok) { location.href = '/login'; return; }
                document.querySelector('main').innerHTML = '${SECRET}';
            });</script>`),
    '/me': (response, isSignedIn) =>
        setTimeout(() => response.writeHead(isSignedIn ? 200 : 401).end(), 200),
    // The login form takes the place of the page, at the same address.
    '/same-address': (response, isSignedIn) =>
        response
            .writeHead(200, HTML)
            .end(
                `<!doctype html><title>Shop</title>${isSignedIn ? `<h1>Shop</h1>${SECRET}` : LOGIN_FORM}`,
            ),
    '/partly': (response, isSignedIn) =>
        response.writeHead(200, HTML).end(TITLE + (isSignedIn ? SECRET : '')),
    '/blank': (response, isSignedIn) =>
        response.writeHead(200, HTML).end(isSignedIn ? TITLE + SECRET : '<!doctype html>'),
    '/stored': (response) => response.writeHead(200, HTML).end(TITLE + SCRIPT),
};

/** The same by path, so that only a path of the site finds something. */
const ANSWERS = new Map(Object.entries(SITE));

/** The address of the site. */
let origin = '';

const SERVER = createServer((request, response) => {
    const isSignedIn = request.headers.cookie?.includes('session=sam') === true;
    const answer = ANSWERS.get(request.url ?? '');
    if (typeof answer === 'function') {
        answer(response, isSignedIn, request);
    } else {
        response.writeHead(404).end();
    }
});

test.beforeAll(async () => {
    SERVER.listen(0, '127.0.0.1');
    await once(SERVER, 'listening');
    const address = SERVER.address();
    origin = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
});

test.afterAll(() => {
    SERVER.closeAllConnections();
    SERVER.close();
});

// The server starts after the config is read, so its address is looked up here.
test.use({
    baseURL: async ({}, use) => {
        await use(origin);
    },
    // The saved login: one part in a cookie, and one in the local storage.
    storageState: async ({}, use) => {
        const cookie = { name: 'session', value: 'sam', domain: '127.0.0.1', path: '/' };
        await use({
            cookies: [
                { ...cookie, expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' as const },
            ],
            origins: [{ origin, localStorage: [{ name: 'login', value: 'yes' }] }],
        });
    },
});

/** A page object for an address. */
function pageAt(path: string) {
    return class extends definePage({
        path,
        sections: {
            title: { heading: (root) => root.getByRole('heading') },
            orders: { list: (root) => root.getByRole('status') },
        },
    }) {};
}

/** Whose `goto()` waits for what only somebody with a sign-in sees. */
class WaitingPage {
    public readonly orders: Locator;
    readonly #page: Page;

    public constructor(page: Page) {
        this.#page = page;
        this.orders = page.getByRole('status');
    }

    public async goto(): Promise<void> {
        await this.#page.goto('/redirect');
        await this.orders.waitFor();
    }
}

/** What `generate-ui` finds out about a page, or `undefined` when it does not look. */
async function lookAt(
    fixtures: IPageTestFixtures,
    pageClass: unknown,
    settings: IAnyPageSettings = {},
): Promise<unknown> {
    const results = await mkdtemp(join(tmpdir(), 'pb-sign-in-'));
    try {
        const [reader] = PageReader.all({ ShopPage: pageClass }, { ShopPage: settings }, results);
        await reader?.visit(fixtures);
        await reader?.visitSignedOut(fixtures);
        const file = join(results, 'ShopPage.signed-out.json');
        return existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : undefined;
    } finally {
        await removeFolder(results);
    }
}

/** Runs the generated test of a page, and gives the message when it fails. */
async function check(
    fixtures: IPageTestFixtures,
    path: string,
    settings: IAnyPageSettings,
): Promise<string> {
    const error: unknown = await new PageTests('ShopPage', pageAt(path), settings)
        .expectNeedsSignIn(fixtures)
        .then(
            () => undefined,
            (reason: unknown) => reason,
        );
    return error instanceof Error ? stripVTControlCharacters(error.message) : '';
}

for (const path of ['/redirect', '/401', '/404', '/script', '/same-address']) {
    test(`a page that is closed is found, and its test passes: ${path}`, async ({ web }) => {
        expect(await lookAt({ web }, pageAt(path))).toEqual({ needsSignIn: true });
        expect(await check({ web }, path, { needsSignIn: true })).toBe('');
    });
}

for (const path of ['/partly', '/stored']) {
    test(`a page that is partly open is found, and its test passes: ${path}`, async ({ web }) => {
        expect(await lookAt({ web }, pageAt(path))).toEqual({ needsSignIn: ['orders.list'] });
        expect(await check({ web }, path, { needsSignIn: ['orders.list'] })).toBe('');
    });
}

test('a page that is the same for everybody is reported as open', async ({ web }) => {
    expect(await lookAt({ web }, pageAt('/open'))).toEqual({ needsSignIn: false });
});

test('a page that breaks without a sign-in is not called closed', async ({ web }) => {
    expect(await lookAt({ web }, pageAt('/breaks'))).toEqual({
        problem: expect.stringContaining('ShopPage answered 500'),
    });
    expect(await check({ web }, '/breaks', { needsSignIn: true })).toContain(
        'ShopPage answered 500, which is not a refusal',
    );
});

test('a `goto()` that waits for the page itself does not hide that it is closed', async ({
    web,
}) => {
    expect(await lookAt({ web }, WaitingPage)).toEqual({ needsSignIn: true });

    await new PageTests('WaitingPage', WaitingPage, { needsSignIn: true }).expectNeedsSignIn({
        web,
    });
});

test('a page with its own `open` is compared by its parts', async ({ web }) => {
    const pageClass = pageAt('/elsewhere');
    const open = async (fixtures: IPageTestFixtures): Promise<object> => {
        await fixtures.web.page.goto('/partly');
        return new pageClass(fixtures.web.page);
    };

    expect(await lookAt({ web }, pageClass, { open })).toEqual({ needsSignIn: ['orders.list'] });
});

test('what `page-data.ts` says already is not looked up again', async ({ web }) => {
    expect(await lookAt({ web }, pageAt('/open'), { needsSignIn: false })).toBeUndefined();
});

test('what `page-data.ts` says also counts for a page that only the project can create', async ({
    page,
}) => {
    // One with a typed API needs the fixtures of the project, which `describe` does without.
    const findApi = (): string => {
        throw new Error('The API "shop" is not known to this page.');
    };
    class ApiPage extends pageAt('/redirect') {
        public readonly shop = findApi();
    }
    const results = await mkdtemp(join(tmpdir(), 'pb-sign-in-'));
    try {
        const [reader] = PageReader.all({ ApiPage }, { ApiPage: { needsSignIn: true } }, results);
        reader?.describe(page);

        const file = await readFile(join(results, 'ApiPage.description.json'), 'utf8');
        expect(JSON.parse(file)).toMatchObject({
            needsSignIn: true,
            problem: expect.stringContaining('not known'),
        });
    } finally {
        await removeFolder(results);
    }
});

test('the visitor of the test stays signed in', async ({ page, web }) => {
    await check({ web }, '/redirect', { needsSignIn: true });

    await page.goto('/redirect');

    await expect(page.getByRole('status')).toBeVisible();
    expect(page.context().browser()?.contexts()).toHaveLength(1);
});

test('a closed page that opens fails its test, and names what it shows', async ({ web }) => {
    const message = await check({ web }, '/open', { needsSignIn: true });

    expect(message).toContain('Somebody without a sign-in should not see ShopPage.');
    expect(message).toContain('ShopPage shows \\"orders.list\\"');
});

test('a part that is no longer hidden fails the test, and only that part', async ({ web }) => {
    const message = await check({ web }, '/open', { needsSignIn: ['orders.list'] });

    expect(message).toContain('should not see these parts of ShopPage.');
    expect(message).toContain('orders.list');
    expect(message).not.toContain('title.heading');
});

test('hidden parts prove nothing on a page that shows nothing, or that is closed', async ({
    web,
}) => {
    const settings = { needsSignIn: ['orders.list'] };

    expect(await check({ web }, '/blank', settings)).toContain('none of its other parts either');
    expect(await check({ web }, '/redirect', settings)).toContain('ShopPage led to /login. If all');
});

test('a part that was renamed is named', async ({ web }) => {
    expect(await check({ web }, '/partly', { needsSignIn: ['orders.gone'] })).toContain(
        'ShopPage has no part "orders.gone"',
    );
});

test.describe('without a saved login', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('nothing is compared', async ({ web }) => {
        expect(await lookAt({ web }, pageAt('/partly'))).toBeUndefined();
    });
});

/** That these compile is a test too. */
const ORDERS_PAGE = pageAt('/partly');
const DATA = {
    OrdersPage: { needsSignIn: ['orders.list'] },
} satisfies TPageData<{ OrdersPage: typeof ORDERS_PAGE }, typeof test>;
type TOrdersPage = InstanceType<typeof ORDERS_PAGE>;
// @ts-expect-error A part of a defined page is checked.
const WRONG_PART: TPageSettings<TOrdersPage, typeof test> = { needsSignIn: ['orders.gone'] };

test('the types accept the names of parts, and no others', async ({ web }) => {
    await new PageTests('OrdersPage', ORDERS_PAGE, DATA.OrdersPage).expectNeedsSignIn({ web });
    expect(WRONG_PART.needsSignIn).toEqual(['orders.gone']);
});
