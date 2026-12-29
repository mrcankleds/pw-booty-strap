// The generated tests of a page whose data comes from a plain address, `dataFrom` in `page-data.ts`,
// because its page object names no typed API.

import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { removeFolder } from '../../../src/lib/testing/remove-folder.ts';
import {
    definePage,
    expect,
    PageReader,
    PageTests,
    test,
    type IPageTestFixtures,
    type TPageData,
    type TPageSettings,
} from '../../../src/pom/index.ts';
import { USERS_API } from '../../api/.generated/users/index.ts';

// Some tests wait for a request that is never sent, so they run side by side.
test.describe.configure({ mode: 'parallel' });

/** A class of the project's own, which knows nothing of this package. */
class PlainPage {
    public readonly none: Locator;
    public readonly error: Locator;
    readonly #page: Page;

    public constructor(page: Page) {
        this.#page = page;
        this.none = page.getByRole('status');
        this.error = page.getByRole('alert');
    }

    public async goto(): Promise<void> {
        await this.#page.goto('/shop');
    }
}

class DefinedPage extends definePage({
    path: '/shop',
    sections: {
        list: {
            none: (root) => root.getByRole('status'),
            error: (root) => root.getByRole('alert'),
        },
    },
}) {}

/** Reads one user, so there is a typed API, but no record for the page to list. */
class UserPage extends definePage({
    path: '/users/1',
    api: USERS_API,
    endpoint: '/users/{id}',
    sections: { user: { error: (root) => root.getByRole('alert') } },
}) {}

/** What the project exports. */
const PAGES = { PlainPage, DefinedPage, UserPage };

/** What `page-data.ts` would say. That this compiles is a test too. */
const DATA = {
    PlainPage: { dataFrom: '/api/products', whenApiFails: 'error', whenEmpty: 'none' },
    DefinedPage: {
        dataFrom: '/api/products',
        whenApiFails: 'list.error',
        whenEmpty: 'list.none',
    },
    UserPage: { whenApiFails: 'user.error' },
} satisfies TPageData<typeof PAGES, typeof test>;

// @ts-expect-error A part of a defined page is checked, also without a typed API.
const WRONG_PART: TPageSettings<DefinedPage, typeof test> = { whenEmpty: 'list.gone' };

/** What the shop's API answers. Its page asks for `products.data`. */
let answer: unknown;
/** The address of the shop. */
let origin = '';

const SERVER = createServer((request, response) => {
    const isApi = request.url?.startsWith('/api/') === true;
    response.writeHead(200, { 'content-type': isApi ? 'application/json' : 'text/html' });
    response.end(
        isApi
            ? JSON.stringify(answer)
            : `<!doctype html><title>Shop</title><p role="status" hidden>Nothing here</p>
               <p role="alert" hidden>Could not load</p><script>
               const show = (role) => { document.querySelector('[role=' + role + ']').hidden = false; };
               fetch('/api/products?page=1').then(async (response) => {
                   if (!response.ok) { show('alert'); return; }
                   const { data } = await response.json();
                   if (data?.length === 0) { show('status'); }
               });</script>`,
    );
});

test.beforeAll(async () => {
    SERVER.listen(0, '127.0.0.1');
    await once(SERVER, 'listening');
    const address = SERVER.address();
    origin = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
});

test.beforeEach(() => {
    answer = { data: [{ id: 1 }], meta: { total: 1 } };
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
});

/** The message of a step that fails or skips. */
async function messageOf(step: Promise<unknown>): Promise<string> {
    const error: unknown = await step.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
    return error instanceof Error ? error.message : '';
}

/** What `generate-ui` sees of a page. */
async function visit(fixtures: IPageTestFixtures, settings: object): Promise<unknown> {
    const folder = await mkdtemp(join(tmpdir(), 'pb-data-source-'));
    try {
        const readers = PageReader.all(PAGES, { PlainPage: settings }, folder);
        await readers.find(({ name }) => name === 'PlainPage')?.visit(fixtures);
        return JSON.parse(await readFile(join(folder, 'PlainPage.visit.json'), 'utf8'));
    } finally {
        await removeFolder(folder);
    }
}

/** Runs both data tests of a page. */
async function expectBothToPass<TPage extends object>(
    tests: PageTests<TPage>,
    web: IPageTestFixtures['web'],
): Promise<void> {
    await tests.expectEmptyShown(await tests.openWithEmptyApi({ web }));
    await web.page.unrouteAll();
    await tests.expectFailureShown(await tests.openWithFailingApi({ web }));
}

test('a hand-written class with `dataFrom` passes both data tests', async ({ web }) => {
    await expectBothToPass(new PageTests('PlainPage', PlainPage, DATA.PlainPage), web);
});

test('a defined page with `dataFrom` passes both data tests', async ({ web }) => {
    await expectBothToPass(new PageTests('DefinedPage', DefinedPage, DATA.DefinedPage), web);
});

test('a page that stays silent when its data fails to load fails', async ({ web }) => {
    const tests = new PageTests('PlainPage', PlainPage, {
        ...DATA.PlainPage,
        whenApiFails: 'none',
    });

    await expect(tests.expectFailureShown(await tests.openWithFailingApi({ web }))).rejects.toThrow(
        'PlainPage should show "none" when its API fails.',
    );
});

for (const [why, settings, content, reason] of [
    ['its answer has two lists', DATA.PlainPage, { data: [], sizes: [] }, 'exactly one list'],
    ['the address is wrong', { dataFrom: '/api/goods', whenEmpty: 'none' }, {}, '/api/goods'],
    ['no address is given', { whenEmpty: 'none' }, {}, "PlainPage: { dataFrom: '/…' }"],
] as const) {
    test(`the test of an empty page is skipped when ${why}`, async ({ web }) => {
        answer = content;
        const tests = new PageTests('PlainPage', PlainPage, settings);

        expect(await messageOf(tests.openWithEmptyApi({ web }))).toContain(reason);
    });
}

for (const dataFrom of ['https://api.test/api/products?page=2', './api/{name}', 'api/products/']) {
    test(`\`dataFrom\` may be written as ${dataFrom}`, async ({ web }) => {
        const tests = new PageTests('PlainPage', PlainPage, { ...DATA.PlainPage, dataFrom });

        await tests.expectFailureShown(await tests.openWithFailingApi({ web }));
    });
}

for (const [what, content, settings, seen] of [
    [
        'the parts that appear',
        { data: [1] },
        { dataFrom: '/api/products' },
        { whenEmpty: 'none', whenApiFails: 'error', wasNotAsked: false },
    ],
    [
        'an answer without one list',
        { id: 1 },
        { dataFrom: '/api/products' },
        { hadNoList: true, whenApiFails: 'error' },
    ],
    [
        'that there was nothing to begin with',
        { data: [] },
        { dataFrom: '/api/products' },
        { hadNothing: true },
    ],
    [
        'an address that the page never asks for',
        { data: [1] },
        { dataFrom: '/api/goods' },
        { wasNotAsked: true },
    ],
] as const) {
    test(`a visit notes ${what}`, async ({ web }) => {
        answer = content;

        expect(await visit({ web }, settings)).toMatchObject({ ...settings, ...seen });
    });
}

test('a visit does not look at the data of a page without an address for it', async ({ web }) => {
    expect(await visit({ web }, {})).toEqual({
        parts: ['none', 'error'],
        hidden: ['none', 'error'],
    });
});

test('a part that is gone is refused by the types only', () => {
    expect(WRONG_PART.whenEmpty).toBe('list.gone');
});
