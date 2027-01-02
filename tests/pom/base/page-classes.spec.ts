// Which page objects `generate-ui` accepts besides those of `definePage`, how each is opened, and what
// counts as a part of it.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { temporaryFolder } from '../../../src/lib/testing/temporary-folder.ts';
import {
    BaseComponent,
    BaseLocator,
    BasePage,
    button,
    definePage,
    expect,
    PageReader,
    PageTests,
    test,
    type TPageData,
    type TPageModule,
} from '../../../src/pom/index.ts';

const SITE = 'https://site.test';

/** A component of this package. */
class SearchBox extends BaseComponent {
    public readonly field = new BaseLocator(this.root.getByRole('textbox'));
}

/** A component of the project's own, which knows the whole page. */
class Banner {
    public readonly title: Locator;
    readonly #page: Page;

    public constructor(page: Page) {
        this.#page = page;
        this.title = this.#page.getByRole('heading');
    }
}

/** Extends `BasePage`, and keeps its elements private as the guide advises. */
class HomePage extends BasePage {
    public readonly path = `${SITE}/home`;
    public readonly search = new SearchBox(this.page.getByRole('search'));
    public readonly buttons = { save: new BaseLocator(this.page.getByRole('button')), retries: 3 };
    // eslint-disable-next-line no-restricted-syntax -- As in the guides: `generate-ui` cannot list a #name.
    private readonly heading = this.page.getByRole('heading');
    protected readonly error = new BaseLocator(this.page.getByRole('alert'));

    public async expectTitle(text: string): Promise<void> {
        await expect(this.heading).toHaveText(text);
    }

    public row(name: string): Locator {
        return this.page.getByRole('row', { name });
    }
}

/** The page object of Playwright's own guide: a `goto()`, and no path. */
class PlainPage {
    public readonly page: Page;
    public readonly heading: Locator;
    public readonly banner: Banner;
    public readonly next: PathPage;

    public constructor(page: Page) {
        this.page = page;
        this.heading = page.getByRole('heading');
        this.banner = new Banner(page);
        this.next = new PathPage(page);
    }

    public async goto(): Promise<void> {
        await this.page.goto(`${SITE}/plain#/first`);
    }
}

/** Has a path, and a `goto()` that needs to be told more. */
class PathPage {
    public readonly path = `${SITE}/path`;
    readonly #page: Page;

    public constructor(page: Page) {
        this.#page = page;
    }

    public async goto(tab: string): Promise<void> {
        await this.#page.goto(`${this.path}?tab=${tab}`);
    }
}

/** Needs more than a page. */
class UserPage {
    public readonly name: Locator;

    public constructor(page: Page, user: { readonly name: string }) {
        this.name = page.getByText(user.name);
    }
}

/** The project's own base class. */
class AppPage {
    public readonly page: Page;

    public constructor(page: Page) {
        this.page = page;
    }

    public async goto(): Promise<void> {
        await this.page.goto(String(Reflect.get(this, 'path')));
    }
}

class OrdersPage extends AppPage {
    public readonly path = `${SITE}/orders`;
}

/** Leaves its path to the classes that extend it. */
abstract class ShopPage extends BasePage {
    public abstract override readonly path: string;
}

class DefinedPage extends definePage({
    path: `${SITE}/defined`,
    sections: { form: { save: button('Save') } },
}) {
    public readonly extra = this.page.getByRole('heading');
}

const PAGES = { HomePage, PlainPage, PathPage, UserPage, OrdersPage, DefinedPage };

/** What `page-data.ts` would say. TypeScript checks the names, except those of private fields. */
const DATA: TPageData<typeof PAGES, typeof test> = {
    HomePage: { hiddenAtFirst: ['buttons.save', 'search', 'error'] },
    PlainPage: { hiddenAtFirst: ['banner.title'] },
    UserPage: {
        open: async ({ web }) => {
            await web.page.goto(`${SITE}/users/1`);
            return new UserPage(web.page, { name: 'Ada' });
        },
    },
    // @ts-expect-error -- a page of `definePage` has no private parts, so a wrong name is an error
    DefinedPage: { hiddenAtFirst: ['form.sav'] },
};

/** Serves one page at every address. */
async function serve(page: Page, script = ''): Promise<void> {
    await page.route(`${SITE}/**`, async (route) => {
        await route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><title>Site</title><h1>Welcome</h1><search><input></search>
                <button hidden>Save</button><p role="alert" hidden>No</p><p>Ada</p><script>${script}</script>`,
        });
    });
}

/** What the reader wrote about each class. */
type TResults = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** Reads the classes of a module as `generate-ui` does, and gives what it wrote. */
async function read(
    page: Page,
    pages: TPageModule,
    step: (reader: PageReader) => Promise<void> | void,
    data: Readonly<Record<string, unknown>> = {},
): Promise<TResults> {
    const results = await temporaryFolder('pb-page-classes-');
    try {
        const found: [string, Readonly<Record<string, unknown>>][] = [];
        for (const reader of PageReader.all(pages, data, results)) {
            await step(reader);
            for (const kind of ['description', 'visit']) {
                const file = join(results, `${reader.name}.${kind}.json`);
                const text = await readFile(file, 'utf8').catch(() => undefined);
                if (text !== undefined) {
                    found.push([
                        reader.name,
                        JSON.parse(text) as Readonly<Record<string, unknown>>,
                    ]);
                }
            }
        }
        return Object.fromEntries(found);
    } finally {
        await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
}

test('each kind of page object is described, with its private fields', async ({ page }) => {
    const found = await read(page, PAGES, (reader) => {
        reader.describe(page);
    });

    expect(found).toMatchObject({
        HomePage: {
            parts: ['search', 'buttons.save', 'heading', 'error'],
            hasNoAddress: false,
        },
        // The parts of another page are not on this one.
        PlainPage: { parts: ['heading', 'banner.title'], hasNoAddress: false },
        PathPage: { parts: [], hasNoAddress: false },
        OrdersPage: { parts: [], hasNoAddress: false },
        DefinedPage: { parts: ['form.save'], hasNoAddress: false },
    });
    expect(found['UserPage']?.['problem']).toContain('name');
});

test('classes that are no page, or do not say where they are, are told apart', async ({ page }) => {
    const others = {
        ...{ AppPage, OrdersPage, ShopPage, Banner, SearchBox, Button: BaseLocator },
        ...{ default: HomePage, helper: () => 1, SITE, old: Function.prototype },
    };

    const found = await read(page, others, (reader) => {
        reader.describe(page);
    });

    const addresses = Object.entries(found).map(([name, { hasNoAddress }]) => [name, hasNoAddress]);
    expect(Object.fromEntries(addresses)).toEqual({
        AppPage: true,
        OrdersPage: false,
        ShopPage: true,
        Banner: true,
    });
});

test('`open` in page-data.ts is enough for a class that does not say where it is', async ({
    page,
    web,
}) => {
    await serve(page);

    const found = await read(page, { UserPage }, async (reader) => reader.visit({ web }), DATA);

    expect(found).toEqual({ UserPage: { parts: ['name'], hidden: [] } });
});

test('a visit opens each kind, and notes what is hidden at first', async ({ page, web }) => {
    await serve(page);
    const pages = { HomePage, PlainPage, PathPage, OrdersPage, DefinedPage };

    const found = await read(page, pages, async (reader) => reader.visit({ web }));

    expect(found).toMatchObject({
        HomePage: { hidden: ['buttons.save', 'error'] },
        PlainPage: { hidden: [] },
        PathPage: { hidden: [] },
        OrdersPage: { hidden: [] },
        DefinedPage: { hidden: ['form.save'] },
    });
    expect(Object.values(found).filter((visit) => 'problem' in visit)).toEqual([]);
});

test('the generated tests open a page by its own goto(), else by its path', async ({
    page,
    web,
}) => {
    await serve(page);

    const plain = await new PageTests('PlainPage', PlainPage).open({ web });
    expect(page.url()).toBe(`${SITE}/plain#/first`);
    await new PageTests('PathPage', PathPage).open({ web });
    expect(page.url()).toBe(`${SITE}/path`);

    expect(plain).toBeInstanceOf(PlainPage);
});

test('a private part that is missing is named', async ({ page, web }) => {
    await serve(page);
    const testsWith = (...hiddenAtFirst: readonly string[]) =>
        new PageTests('HomePage', HomePage, { hiddenAtFirst });

    await testsWith('buttons.save', 'error').open({ web });
    await expect(testsWith('buttons.save').open({ web })).rejects.toThrow('"error"');
});

test('a page without a path still notices that the visitor was sent elsewhere', async ({
    page,
    web,
}) => {
    await serve(page, "if (location.pathname === '/plain') location.href = '/login';");

    await expect(new PageTests('PlainPage', PlainPage).open({ web })).rejects.toThrow(
        'PlainPage sent the visitor from /plain to /login.',
    );
});

test('a class that does not say where it is explains what to add', async ({ web }) => {
    await expect(new PageTests('Banner', Banner).open({ web })).rejects.toThrow(
        'Banner does not say where it is. Give it a `path`, or set `open` for it in page-data.ts.',
    );
});

test('a record is looked for only on a page that was opened', async ({ page }) => {
    const tests = new PageTests('PlainPage', PlainPage);

    await expect(tests.expectRecord(new PlainPage(page), { name: 'Ada-0a1b2c3d' })).rejects.toThrow(
        'Open PlainPage with `open` of its PageTests first.',
    );
});
