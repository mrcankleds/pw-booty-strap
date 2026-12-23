import { expect, test } from '../../src/pom/index.ts';
import {
    Button,
    Cell,
    Checkbox,
    ColumnHeader,
    Dialog,
    Element,
    ElementDescriptor,
    Link,
    MenuItem,
    Option,
    ProgressBar,
    Radio,
    Row,
    Slider,
    Switch,
    Tab,
    TextInput,
    TreeItem,
    button,
    cell,
    checkbox,
    columnHeader,
    defineComponent,
    defineElement,
    definePage,
    link,
    menuItem,
    option,
    progressBar,
    radio,
    row,
    slider,
    tab,
    textInput,
    toggleSwitch,
    treeItem,
} from '../../src/pom/index.ts';

const HTML = `
    <h1>Sign in</h1>
    <label>Email <input name="email"></label>
    <label><input type="checkbox"> Remember me</label>
    <a href="/help">Help</a>
    <span class="price">30</span>
    <div role="dialog" aria-label="Terms"><label><input type="checkbox"> I agree</label><button>Close</button></div>
`;

/** A project's own element class, without a static role. */
class PriceTag extends Element {
    public async expectAmount(amount: number): Promise<void> {
        await this.expectText(String(amount));
    }
}

class LoginForm extends defineComponent({
    email: textInput('Email'),
    remember: checkbox('Remember me'),
}) {}

class LoginPage extends definePage({
    path: 'https://pom.test/login',
    sections: {
        intro: {
            heading: (root) => root.getByRole('heading'),
            help: link('Help'),
            price: defineElement(PriceTag, (root) => root.locator('.price')),
        },
        form: (root) => new LoginForm(root),
        terms: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Terms' }), {
                closeButton: 'Close',
                elements: { agree: checkbox('I agree') },
            }),
    },
}) {}

test.describe('defineElement', () => {
    test.beforeEach(async ({ page }) => {
        await page.route('https://pom.test/login', async (route) =>
            route.fulfill({ contentType: 'text/html', body: HTML }),
        );
    });

    test('builds each entry as its own element class', async ({ web }) => {
        const login = await web.open(LoginPage);
        const { email, remember } = login.form;

        expect(email).toBeInstanceOf(TextInput);
        expect(remember).toBeInstanceOf(Checkbox);
        expect(login.intro.help).toBeInstanceOf(Link);
        expect(login.intro.price).toBeInstanceOf(PriceTag);
        expect(login.intro.heading).toBeInstanceOf(Element);

        await email.expectEmpty();
        await email.fill('ada@example.com');
        await email.expectValue('ada@example.com');
        await remember.setChecked(true);
        await remember.expectChecked();
        await login.intro.help.expectHref('/help');
        await login.intro.price.expectAmount(30);
        await expect(login.intro.help.locator).toHaveText('Help');
    });

    test('works in the elements map of a configurable component', async ({ web }) => {
        const login = await web.open(LoginPage);
        const { agree } = login.terms.elements;
        expect(agree).toBeInstanceOf(Checkbox);
        await agree.expectUnchecked();
        await expect(login.terms.locators.agree).toHaveCount(1);
    });

    test('rejects an accessible name for a class without a role', () => {
        expect(() => new ElementDescriptor(PriceTag, 'Price', undefined)).toThrow(
            'PriceTag has no static ROLE, so "Price" cannot be found by accessible name. Pass a locator or resolver instead.',
        );
    });

    test('types each element by its class at compile time', ({ page }) => {
        const login = new LoginPage(page);
        expect(login.intro.help).toBeInstanceOf(Link);

        // @ts-expect-error -- a plain resolver is a generic Element, not a Checkbox
        const plain: unknown = login.intro.heading.setChecked;
        // @ts-expect-error -- a TextInput is not a Checkbox
        const input: unknown = login.form.email.setChecked;
        expect([plain, input]).toEqual([undefined, undefined]);

        // @ts-expect-error -- a class without a static role cannot be found by accessible name
        expect(() => defineElement(PriceTag, 'Price')).toThrow();
    });
});

/** Each short function, the class it creates and markup that only its own role finds. */
const CONTROLS = [
    { part: button('X'), type: Button, html: '<button>X</button>' },
    { part: link('X'), type: Link, html: '<a href="#">X</a>' },
    { part: textInput('X'), type: TextInput, html: '<input aria-label="X">' },
    { part: checkbox('X'), type: Checkbox, html: '<input type="checkbox" aria-label="X">' },
    { part: radio('X'), type: Radio, html: '<input type="radio" aria-label="X">' },
    { part: toggleSwitch('X'), type: Switch, html: '<div role="switch" aria-label="X"></div>' },
    { part: slider('X'), type: Slider, html: '<input type="range" aria-label="X">' },
    { part: progressBar('X'), type: ProgressBar, html: '<progress aria-label="X"></progress>' },
    { part: tab('X'), type: Tab, html: '<div role="tablist"><div role="tab">X</div></div>' },
    {
        part: menuItem('X'),
        type: MenuItem,
        html: '<ul role="menu"><li role="menuitem">X</li></ul>',
    },
    { part: option('X'), type: Option, html: '<ul role="listbox"><li role="option">X</li></ul>' },
    {
        part: treeItem('X'),
        type: TreeItem,
        html: '<ul role="tree"><li role="treeitem">X</li></ul>',
    },
    { part: row('X'), type: Row, html: '<table aria-label="t"><tr><td>X</td></tr></table>' },
    { part: cell('X'), type: Cell, html: '<table><tr><td>X</td><td>Y</td></tr></table>' },
    {
        part: columnHeader('X'),
        type: ColumnHeader,
        html: '<table><thead><tr><th>X</th><th>Y</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    },
] as const;

test.describe('short functions', () => {
    for (const { part, type, html } of CONTROLS) {
        test(`${type.name} is found by its own role`, async ({ page }) => {
            // The decoys share the name but not the role, so only the right one may match.
            const others = CONTROLS.filter((other) => other.type !== type).map((o) => o.html);
            await page.setContent(`<main>${html}</main><aside hidden>${others.join('')}</aside>`);
            const element = part.build(page.locator('body'));

            expect(element).toBeInstanceOf(type);
            await expect(element.locator).toHaveCount(1);
        });
    }

    test('take a pattern or a locator function as well as a name', async ({ page }) => {
        await page.setContent('<button data-testid="b">Basket (2)</button>');
        const body = page.locator('body');
        await button(/^Basket/)
            .build(body)
            .expectVisible();
        await button((root) => root.getByTestId('b'))
            .build(body)
            .expectEnabled();
    });
});

test.describe('defineElement accessible names', () => {
    test('accepts a regular expression', async ({ page }) => {
        await page.setContent('<a href="/help">Help centre</a>');
        const help = defineElement(Link, /^help/i).build(page.locator('body'));
        await help.expectHref('/help');
    });

    test('finds text, password, search and number inputs as a TextInput', async ({ page }) => {
        await page.setContent(`
            <label>Name <input></label>
            <label>Password <input type="password"></label>
            <label>Query <input type="search"></label>
            <label>Quantity <input type="number"></label>
        `);
        const body = page.locator('body');
        for (const [name, value] of [
            ['Name', 'Ada'],
            ['Password', 'demo'],
            ['Query', 'boats'],
            ['Quantity', '3'],
        ] as const) {
            const input = defineElement(TextInput, name).build(body);
            await input.fill(value, { timeout: 2000 });
            await input.expectValue(value, { timeout: 2000 });
        }
    });
});

test.describe('TextInput in a frame', () => {
    test('asserts that a field is required', async ({ page }) => {
        await page.setContent('<iframe srcdoc="<input aria-label=Name required>"></iframe>');
        const name = new TextInput(page.frameLocator('iframe').getByRole('textbox'));
        await name.expectRequired({ timeout: 2000 });
    });
});
