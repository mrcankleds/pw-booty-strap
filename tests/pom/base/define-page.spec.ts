import {
    expect,
    test,
    BaseComponent,
    ApiClient,
    BasePage,
    button,
    Dialog,
    definePage,
    Element,
    PageTests,
    TextInput,
    textInput,
    within,
} from '../../../src/pom/index.ts';
import { USERS_API } from '../../api/.generated/users/index.ts';

const HTML = `
    <h1>Sign in</h1>
    <label>Email <input name="email"></label>
    <button>Sign in</button>
    <span data-testid="help">Help</span>
    <div role="dialog" aria-label="Cookies">
        <p class="body">We use cookies.</p>
        <button>Accept all</button>
        <button>Close</button>
    </div>
    <section class="counter"><button>Clicked 0 times</button></section>
`;

/** A hand-written component, to show that a section can be any component. */
class Counter extends BaseComponent {
    public async expectCount(count: number): Promise<void> {
        await expect(this.root.getByRole('button')).toHaveText(`Clicked ${String(count)} times`);
    }
}

class LoginPage extends definePage({
    path: 'https://pom.test/login',
    sections: {
        form: {
            heading: (root) => root.locator('h1'),
            email: textInput('Email'),
            submit: button('Sign in'),
            help: button((root) => root.getByTestId('help')),
            counter: (root) => new Counter(root.locator('.counter')),
        },
        cookies: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cookies' }), {
                closeButton: 'Close',
                elements: {
                    body: (dialog) => dialog.locator('.body'),
                    accept: button('Accept all'),
                },
            }),
    },
}) {
    public submitted = false;

    public async signIn(email: string): Promise<void> {
        await this.form.email.fill(email);
        await this.form.submit.click();
        this.submitted = true;
    }
}

test.describe('definePage', () => {
    test.beforeEach(async ({ page }) => {
        await page.route('https://pom.test/login', async (route) =>
            route.fulfill({ contentType: 'text/html', body: HTML }),
        );
    });

    test('builds groups of parts and whole components as sections', async ({ web }) => {
        const login = await web.open(LoginPage);

        expect(login).toBeInstanceOf(BasePage);
        expect(login.path).toBe('https://pom.test/login');
        expect(login.form.heading).toBeInstanceOf(Element);
        expect(login.form.email).toBeInstanceOf(TextInput);
        await login.form.heading.expectText('Sign in');
        await expect(login.form.submit.locator).toHaveText('Sign in');
        await expect(login.form.help.locator).toHaveText('Help');
        await login.form.counter.expectCount(0);
        expect(login.cookies).toBeInstanceOf(Dialog);
        await login.cookies.elements.body.expectText('We use cookies.');
        await expect(login.cookies.locators.accept).toBeVisible();

        await login.signIn('ada@example.com');
        expect(login.submitted).toBe(true);
        await login.form.email.expectValue('ada@example.com');
    });

    test('looks parts up in the whole document', async ({ page }) => {
        const login = new LoginPage(page);
        await page.goto(login.path);
        await expect(login.root).toHaveCount(1);
        await expect(login.root).toHaveJSProperty('nodeName', 'HTML');
    });

    test('scopes a section and its generated checks to one container', async ({ page, web }) => {
        const path = 'https://pom.test/shop';
        class Shop extends definePage({
            path,
            sections: {
                basket: within((root) => root.getByRole('region', { name: 'Basket' }), {
                    title: (root) => root.getByRole('heading'),
                    remove: button('Remove'),
                }),
                apples: within((root) => root.getByRole('listitem').filter({ hasText: 'Apples' }), {
                    remove: button('Remove'),
                }),
            },
        }) {}
        const body = `<button>Remove</button>
            <section aria-label="Basket"><h1>Basket</h1><button>Remove</button></section>
            <ul><li>Apples <button>Remove</button></li><li>Oranges <button>Remove</button></li></ul>`;
        await page.route(path, async (route) => route.fulfill({ contentType: 'text/html', body }));
        const shop = await new PageTests('Shop', Shop).open({ web });

        await shop.basket.expectVisible();
        await shop.basket.title.expectText('Basket');
        await expect(shop.basket.remove.locator).toHaveCount(1);
        await expect(shop.apples.remove.locator.locator('..')).toContainText('Apples');
        // @ts-expect-error -- scoped sections have only their declared names and component methods
        const unknownPart: unknown = shop.basket.remvoe;
        expect(unknownPart).toBeUndefined();

        await page.route(shop.path, async (route) =>
            route.fulfill({ contentType: 'text/html', body: body.replace('<h1>Basket</h1>', '') }),
        );
        await expect(new PageTests('Shop', Shop).open({ web })).rejects.toThrow('"basket.title"');
        await new PageTests('Shop', Shop, { hiddenAtFirst: ['basket.title'] }).open({ web });
        await new PageTests('Shop', Shop, { hiddenAtFirst: ['basket'] }).open({ web });
    });

    test('works with no sections at all', async ({ page }) => {
        class Plain extends definePage({ path: 'https://pom.test/login' }) {}
        const plain = await new Plain(page).goto();
        await expect(plain.root).toHaveCount(1);
        // @ts-expect-error -- a page without sections has no other properties
        const missing: unknown = plain.form;
        expect(missing).toBeUndefined();
    });

    test('rejects a section name that the page already uses', ({ page }) => {
        const part = { save: button('Save') };
        const pages = {
            // @ts-expect-error -- `goto` would replace the page's own method
            goto: definePage({ path: '/', sections: { goto: part } }),
            // @ts-expect-error -- `api` belongs to the page's API
            api: definePage({ path: '/', sections: { api: part } }),
            // @ts-expect-error -- `then` would make `await web.open(...)` treat the page as a promise
            then: definePage({ path: '/', sections: { then: part } }),
        };
        for (const [name, pageClass] of Object.entries(pages)) {
            expect(() => new pageClass(page)).toThrow(
                `DefinedPage cannot use the name "${name}" here, because it is already used. Choose another name.`,
            );
        }
        // Inside a section every name is free.
        const free = new (definePage({ path: '/', sections: { form: { goto: button('Go') } } }))(
            page,
        );
        expect(free.form.goto).toBeDefined();
    });

    test('explains a part or section that is not one', ({ page }) => {
        // @ts-expect-error -- a bare name does not say what kind of thing it is
        const bareName = definePage({ path: '/', sections: { form: { save: 'Save' } } });
        expect(() => new bareName(page)).toThrow(
            `"save" must say what it is, such as button('Save') or (root) => root.getByText('Saved').`,
        );
        // @ts-expect-error -- a single control belongs in a group
        const control = definePage({ path: '/', sections: { save: button('Save') } });
        // @ts-expect-error -- and so does a single locator
        const locator = definePage({ path: '/', sections: { save: (root) => root } });
        for (const pageClass of [control, locator]) {
            expect(() => new pageClass(page)).toThrow(
                'The section "save" must be a group of parts or a component.',
            );
        }
    });

    test('types every name and rejects unknown ones at compile time', ({ page }) => {
        const login = new LoginPage(page);
        expect(login.form.help).toBeDefined();

        // @ts-expect-error -- unknown parts are rejected
        const part: unknown = login.form.missing;
        // @ts-expect-error -- unknown elements of a component are rejected
        const nested: unknown = login.cookies.elements.missing;
        // @ts-expect-error -- unknown sections are rejected
        const section: unknown = login.missing;
        expect([part, nested, section]).toEqual([undefined, undefined, undefined]);

        const readApi = (): unknown =>
            // @ts-expect-error -- a page without an API has no typed api
            login.api.get;
        expect(readApi).toThrow(TypeError);

        // @ts-expect-error -- unknown configuration keys are rejected
        expect(definePage({ path: '/', bogus: true })).toBeDefined();
    });

    test('types api from constructor options', async ({ page, web }) => {
        const apiUrl = 'https://api.pom.test';
        const screenClass = definePage({ path: 'https://pom.test/login' });
        class Typed extends definePage({ path: 'https://pom.test/login' })<{ apiUrl: string }> {}

        const client: ApiClient = new screenClass(page, { apiUrl }).api;
        expect(client).toBeInstanceOf(ApiClient);

        const opened = await web.open(screenClass, { apiUrl });
        const openedClient: ApiClient = opened.api;
        expect(openedClient).toBeInstanceOf(ApiClient);

        const typed: ApiClient = new Typed(page, { apiUrl }).api;
        expect(typed).toBeInstanceOf(ApiClient);
        const typedOpened: ApiClient = (await web.open(Typed, { apiUrl })).api;
        expect(typedOpened).toBeInstanceOf(ApiClient);
    });

    test('rejects what constructor options cannot support', ({ page }) => {
        const apiUrl = 'https://api.pom.test';
        const screenClass = definePage({ path: '/' });
        class Typed extends definePage({ path: '/' })<{ apiUrl: string }> {}
        class Plain extends definePage({ path: '/' }) {}

        const readNone = (): unknown => {
            // @ts-expect-error -- without options there is no typed api
            const client: ApiClient = new screenClass(page).api;
            return client;
        };
        expect(readNone()).toBeUndefined();
        // @ts-expect-error -- apiUrl must be a string
        expect(() => new screenClass(page, { apiUrl: 1 })).toThrow();
        // @ts-expect-error -- Typed requires its options
        expect(() => new Typed(page)).not.toThrow();
        // @ts-expect-error -- known limit: a plain subclass keeps the default options type
        const plainClient: ApiClient = new Plain(page, { apiUrl }).api;
        expect(plainClient).toBeInstanceOf(ApiClient);
    });

    test('a configured api wins over a passed apiUrl', ({ page }) => {
        class Configured extends definePage({ path: '/', api: USERS_API }) {}
        const configured = new Configured(page, { apiUrl: 'https://ignored.pom.test' });
        expect(typeof configured.api.getUserById).toBe('function');
        expect(typeof configured.api.getUserById).toBe('function');
    });
});
