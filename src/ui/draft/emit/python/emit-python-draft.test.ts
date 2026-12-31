import { expect, test } from 'bun:test';
import type { IPageArea, IPagePart } from '../../../../lib/page-draft.ts';
import { renderPythonDraft } from './emit-python-draft.ts';

/** Renders a page, and gives the lines that set its attributes. */
function attributesOf(...areas: readonly IPageArea[]): string {
    const text = renderPythonDraft('ShopPage', { path: '/', areas, leftOut: {} });
    const start = text.indexOf('self.page = page\n\n') + 'self.page = page\n\n'.length;
    return text.slice(start, text.indexOf('\n\n    def goto')).replace(/^ {8}/gmu, '');
}

/** An area with everything that belongs to no other. */
const main = (...parts: readonly IPagePart[]): IPageArea => ({ role: 'main', parts });

test('writes a plain Playwright class', () => {
    const text = renderPythonDraft('LoginPage', {
        path: '/login?from="home"',
        areas: [
            { role: 'form', parts: [{ role: 'textbox', name: 'Email' }] },
            { role: 'contentinfo', parts: [{ role: 'button', name: 'Basket', piece: 'start' }] },
        ],
        leftOut: {},
    });

    expect(text).toStartWith(
        'import re\n\nfrom playwright.sync_api import Page\n\n\n# A first draft',
    );
    expect(text).toEndWith(`class LoginPage:
    def __init__(self, page: Page) -> None:
        self.page = page

        # form
        self.email = page.get_by_role("textbox", name="Email", exact=True)

        # footer
        self.basket = page.get_by_role("button", name=re.compile("^Basket"))

    def goto(self) -> None:
        self.page.goto("/login?from=\\"home\\"")
`);
});

test('imports re only when a name is a pattern', () => {
    const look = { path: '/', areas: [main({ role: 'link', name: 'Help' })], leftOut: {} };
    expect(renderPythonDraft('ShopPage', look)).toStartWith('from playwright.sync_api import Page');
});

test('writes each kind of part, and breaks a long line', () => {
    expect(
        attributesOf(
            main(
                { role: 'heading', level: 1 },
                { role: 'table', items: ['Name'] },
                { role: 'link', name: 'Help', within: { role: 'contentinfo' } },
                { role: 'textbox', name: 'The address that we send the parcel to' },
            ),
        ),
    ).toBe(`# main
self.title = page.get_by_role("heading", level=1)
self.table = page.get_by_role("table")
self.help = page.get_by_role("contentinfo").get_by_role(
    "link", name="Help", exact=True
)
self.the_address_that_we = page.get_by_role(
    "textbox", name="The address that we send the parcel to", exact=True
)`);
});

test('looks inside an area that tells its parts apart', () => {
    expect(
        attributesOf({
            role: 'region',
            name: 'Basket',
            scoped: true,
            parts: [{ role: 'button', name: 'Remove' }],
        }),
    ).toBe(`# Basket
self.basket = page.get_by_role("region", name="Basket", exact=True)
self.remove = self.basket.get_by_role("button", name="Remove", exact=True)`);
});

test('gives each attribute a name of its own that Python allows', () => {
    const names = (...areas: readonly IPageArea[]): readonly string[] =>
        [...attributesOf(...areas).matchAll(/^self\.(\S+) =/gmu)].map(([, name = '']) => name);
    const button = (name: string): IPagePart => ({ role: 'button', name });

    expect(names(main(button('From'), button('Page'), button('Your VAT number')))).toEqual([
        'from_button',
        'page_button',
        'your_vat_number',
    ]);
    expect(names(main(button('2 items'), button('Été'), button('★')))).toEqual([
        'main_2_items',
        'ete',
        'button',
    ]);
    expect(
        names(main(button('Help')), {
            role: 'contentinfo',
            parts: [button('Help'), { role: 'link', name: 'Help' }],
        }),
    ).toEqual(['help', 'help_button', 'help_link']);
    expect(names({ role: 'region', name: '2026', scoped: true, parts: [button('1')] })).toEqual([
        'area',
        'part',
    ]);
});

test('a name from the page cannot become code', () => {
    const name = 'a"\n)\\b\u2028';

    const lines = attributesOf(main({ role: 'link', name })).split('\n');

    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(String.raw`name="a\"\n)\\b\u2028", exact=True`);
});
