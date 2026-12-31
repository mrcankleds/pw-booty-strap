import { expect, test } from 'bun:test';
import type { IPagePart } from '../../../lib/page-draft.ts';
import { renderDraft } from './emit-draft.ts';

/** Renders a page with one area, and gives the lines of its parts. */
function partsOf(...parts: readonly IPagePart[]): string {
    const text = renderDraft('ShopPage', {
        path: '/',
        areas: [{ role: 'main', parts }],
        leftOut: {},
    });
    const start = text.indexOf('main: {\n') + 'main: {\n'.length;
    return text.slice(start, text.indexOf('\n        },', start)).replace(/^ {12}/gmu, '');
}

test('writes a page object with its imports, classes first', () => {
    const text = renderDraft('LoginPage', {
        path: "/login?from='home'",
        areas: [
            { role: 'form', parts: [{ role: 'textbox', name: 'Email' }] },
            {
                role: 'contentinfo',
                parts: [{ role: 'combobox', name: 'Language', items: ['English'] }],
            },
        ],
        leftOut: {},
    });

    expect(text).toStartWith(
        "import { Select, definePage, textInput } from 'pw-booty-strap/pom';\n\n// A first draft",
    );
    expect(text).toEndWith(`export class LoginPage extends definePage({
    path: '/login?from=\\'home\\'',
    sections: {
        form: {
            email: textInput('Email'),
        },
        footer: {
            language: (root) =>
                new Select(root.getByRole('combobox', { name: 'Language', exact: true }), {
                    options: { english: 'English' },
                }),
        },
    },
}) {}
`);
});

test('writes each kind of part', () => {
    expect(
        partsOf(
            { role: 'heading', level: 1 },
            { role: 'heading', name: 'Offers' },
            { role: 'button', name: 'Basket', piece: 'start' },
            { role: 'link', name: 'Dashboard', piece: 'part' },
            { role: 'spinbutton', name: 'Age' },
            { role: 'switch', name: "Don't track" },
            { role: 'combobox', name: 'Country' },
            { role: 'link', name: 'Help', within: { role: 'contentinfo' } },
            { role: 'table', items: ['Name'] },
        ),
    ).toBe(`title: (root) => root.getByRole('heading', { level: 1 }),
offersHeading: (root) => root.getByRole('heading', { name: 'Offers', exact: true }),
basket: button(/^Basket/),
dashboard: link(/Dashboard/),
age: textInput('Age'),
dontTrack: toggleSwitch('Don\\'t track'),
country: (root) => root.getByRole('combobox', { name: 'Country', exact: true }),
help: link((root) => root.getByRole('contentinfo').getByRole('link', { name: 'Help', exact: true })),
table: (root) =>
    new Table(root.getByRole('table'), {
        columns: { name: 'Name' },
    }),`);
});

test('writes a whole scoped section and avoids its component members in part names', () => {
    const basket = { role: 'region', name: 'Basket' };
    const text = renderDraft('ShopPage', {
        path: '/',
        areas: [
            {
                ...basket,
                scoped: true,
                parts: [
                    { role: 'button', name: 'Remove' },
                    { role: 'button', name: 'Root' },
                ],
            },
        ],
        leftOut: {},
    });

    expect(text).toStartWith("import { button, definePage, within } from 'pw-booty-strap/pom';");
    expect(
        text,
    ).toContain(`basket: within((page) => page.getByRole('region', { name: 'Basket', exact: true }), {
            remove: button('Remove'),
            rootButton: button('Root'),
        }),`);
});

test('a name from the page cannot become code', () => {
    const name = "a/;alert(1)//\\'\u2028";

    const text = partsOf({ role: 'button', name, piece: 'start' }, { role: 'link', name });

    expect(text.split('\n')).toHaveLength(2);
    expect(text).toContain(String.raw`button(/^a\/;alert\(1\)\/\/\\'\u2028/)`);
    expect(text).toContain(String.raw`link('a/;alert(1)//\\\'\u2028')`);
});
