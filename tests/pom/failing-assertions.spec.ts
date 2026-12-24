import { expect, test, type Page } from '@playwright/test';
import {
    Accordion,
    Combobox,
    DatePicker,
    Drawer,
    GridCell,
    Link,
    Navigation,
    Popover,
    Row,
    Slider,
    Stepper,
    Table,
    Tabs,
    TextField,
    TreeItem,
    type TAssertionOptions,
} from '../../src/pom/index.ts';

// Every assertion must be able to fail: each one here is made on the wrong state.

const SOON: TAssertionOptions = { timeout: 200 };

type TWrong = readonly [name: string, html: string, assert: (page: Page) => Promise<void>];

const accordion = (page: Page) => new Accordion(page.locator('#r'), { items: { a: 'A' } });
const navigation = (page: Page) =>
    new Navigation(page.locator('#r'), { links: {}, sections: { p: 'P' } });
const popover = (page: Page) => new Popover(page.locator('#r'), { trigger: 'T' });
const field = (page: Page) =>
    new TextField(page.locator('#r'), { description: (root) => root.locator('#d') });

const ACCORDION =
    '<div id="r"><h3><button aria-expanded="true" aria-controls="p">A</button></h3><div id="p" role="region">Body</div></div>';
const section = (open: boolean) =>
    `<nav id="r"><ul><li><button aria-expanded="${String(open)}">P</button></li></ul></nav>`;
const trigger = (open: boolean) =>
    `<button aria-expanded="${String(open)}">T</button><section id="r">Body</section>`;
const TEXT_FIELD =
    '<div id="r"><label>Email <input aria-describedby="d" value="a"></label><p id="d">Hint</p></div>';
const tree = (open: boolean) =>
    `<ul role="tree"><li id="i" role="treeitem" aria-expanded="${String(open)}" aria-selected="false">I</li></ul>`;

const WRONG: readonly TWrong[] = [
    [
        'Accordion.expectPanelText',
        ACCORDION,
        async (p) => accordion(p).expectPanelText('a', 'Other', SOON),
    ],
    [
        'Combobox.expectValue',
        '<div id="r"><input role="combobox" value="a"></div>',
        async (p) => new Combobox(p.locator('#r')).expectValue('b', SOON),
    ],
    [
        'DatePicker.expectValue',
        '<div id="r"><input value="a"></div>',
        async (p) => new DatePicker(p.locator('#r')).expectValue('b', SOON),
    ],
    [
        'Drawer.expectClosed',
        '<div id="r">Menu</div>',
        async (p) => new Drawer(p.locator('#r')).expectClosed(SOON),
    ],
    [
        'ExpandableComponent.expectClosed',
        '<div id="r"><input role="combobox" aria-expanded="true"></div>',
        async (p) => new Combobox(p.locator('#r')).expectClosed(SOON),
    ],
    [
        'OpenableComponent.expectClosed',
        '<div id="r">Body</div>',
        async (p) => popover(p).expectClosed(SOON),
    ],
    [
        'GridCell.expectSelected',
        '<table role="grid"><tr><td id="c" aria-selected="false">1</td></tr></table>',
        async (p) => new GridCell(p.locator('#c')).expectSelected(SOON),
    ],
    [
        'Row.expectNotSelected',
        '<table role="grid"><tr id="c" aria-selected="true"><td>1</td></tr></table>',
        async (p) => new Row(p.locator('#c')).expectNotSelected(SOON),
    ],
    [
        'Link.expectHref',
        '<a id="r" href="/a">A</a>',
        async (p) => new Link(p.locator('#r')).expectHref('/b', SOON),
    ],
    [
        'Navigation.expectSectionCollapsed',
        section(true),
        async (p) => navigation(p).expectSectionCollapsed('p', SOON),
    ],
    [
        'Navigation.expectSectionExpanded',
        section(false),
        async (p) => navigation(p).expectSectionExpanded('p', SOON),
    ],
    [
        'Popover.expectTriggerCollapsed',
        trigger(true),
        async (p) => popover(p).expectTriggerCollapsed(SOON),
    ],
    [
        'Popover.expectTriggerExpanded',
        trigger(false),
        async (p) => popover(p).expectTriggerExpanded(SOON),
    ],
    [
        'Slider.expectValueText',
        '<div id="r" role="slider" tabindex="0" aria-valuenow="1" aria-valuetext="low">S</div>',
        async (p) => new Slider(p.locator('#r')).expectValueText('high', SOON),
    ],
    [
        'Stepper.expectCurrent',
        '<div id="r"><ol><li aria-current="step">One</li><li>Two</li></ol></div>',
        async (p) =>
            new Stepper(p.locator('#r'), { steps: { one: 'One', two: 'Two' } }).expectCurrent(
                'two',
                SOON,
            ),
    ],
    [
        'Table.expectColumnTexts',
        '<table id="r"><thead><tr><th>Name</th></tr></thead><tbody><tr><td>Ada</td></tr></tbody></table>',
        async (p) =>
            new Table(p.locator('#r'), { columns: { name: 'Name' } }).expectColumnTexts(
                'name',
                ['Grace'],
                SOON,
            ),
    ],
    [
        'Tabs.expectPanelText',
        '<div id="r"><div role="tablist"><button role="tab" aria-selected="true" aria-controls="p">A</button></div><div id="p" role="tabpanel">Body</div></div>',
        async (p) => new Tabs(p.locator('#r'), { tabs: { a: 'A' } }).expectPanelText('Other', SOON),
    ],
    [
        'TextField.expectDescription',
        TEXT_FIELD,
        async (p) => field(p).expectDescription('Other', SOON),
    ],
    ['TextField.expectLabel', TEXT_FIELD, async (p) => field(p).expectLabel('Other', SOON)],
    ['TextField.expectRequired', TEXT_FIELD, async (p) => field(p).expectRequired(SOON)],
    ['TextField.expectValue', TEXT_FIELD, async (p) => field(p).expectValue('b', SOON)],
    [
        'TreeItem.expectCollapsed',
        tree(true),
        async (p) => new TreeItem(p.locator('#i')).expectCollapsed(SOON),
    ],
    [
        'TreeItem.expectExpanded',
        tree(false),
        async (p) => new TreeItem(p.locator('#i')).expectExpanded(SOON),
    ],
    [
        'TreeItem.expectSelected',
        tree(false),
        async (p) => new TreeItem(p.locator('#i')).expectSelected(SOON),
    ],
];

test.describe('an assertion on the wrong state fails', () => {
    for (const [name, html, assert] of WRONG) {
        test(name, async ({ page }) => {
            await page.setContent(html);

            // The message must be the matcher's own, and not that of a selector that finds nothing.
            const problem = String(await assert(page).catch((error: unknown) => error));
            expect(problem).toMatch(/expect|Expected/u);
            expect(problem).not.toContain('not found');
        });
    }

    test('DatePicker.expectOpen, whose closed calendar is not on the page', async ({ page }) => {
        await page.setContent('<div id="r"><input></div>');
        const calendar = new DatePicker(page.locator('#r'));
        await expect(calendar.expectOpen(SOON)).rejects.toThrow(/getByRole\('dialog'\)/u);
    });
});
