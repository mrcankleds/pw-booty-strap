import { expect, test, type Page } from '@playwright/test';
import {
    Accordion,
    CheckboxGroup,
    Listbox,
    Navigation,
    RangeSlider,
    Select,
    Table,
    Tabs,
} from '../../src/pom/index.ts';

// Playwright runs tests without checking types, so a misspelt name reaches the component.
const TYPO = 'appel' as 'apple';

const MARKUP = `
    <div id="root">
        <label><input type="checkbox" checked />Apple</label>
        <label>Apple<input type="range" min="0" max="9" value="4" /></label>
    </div>`;

/** Every call that takes a configured name, by component. */
const CALLS: Readonly<Record<string, (page: Page) => Promise<unknown>>> = {
    Listbox: async (page) =>
        new Listbox(page.locator('#root'), { options: { apple: 'Apple' } }).select(TYPO),
    Tabs: async (page) =>
        new Tabs(page.locator('#root'), { tabs: { apple: 'Apple' } }).select(TYPO),
    Select: async (page) =>
        new Select(page.locator('#root'), { options: { apple: 'Apple' } }).select(TYPO),
    Navigation: async (page) =>
        new Navigation(page.locator('#root'), { links: { apple: 'Apple' } }).navigateTo(TYPO),
    Accordion: async (page) =>
        new Accordion(page.locator('#root'), { items: { apple: 'Apple' } }).expand(TYPO),
    Table: async (page) =>
        new Table(page.locator('#root'), { columns: { apple: 'Apple' } }).columnTexts(TYPO),
    'CheckboxGroup.setChecked': async (page) =>
        new CheckboxGroup(page.locator('#root'), { checkboxes: { apple: 'Apple' } }).setChecked([
            TYPO,
        ]),
    'RangeSlider.expectValues': async (page) =>
        new RangeSlider(page.locator('#root'), { thumbs: { apple: 'Apple' } }).expectValues({
            [TYPO]: 9,
        }),
    'RangeSlider.setRange': async (page) =>
        new RangeSlider(page.locator('#root'), { thumbs: { apple: 'Apple' } }).setRange({
            [TYPO]: 9,
        }),
};

for (const [call, run] of Object.entries(CALLS)) {
    test(`${call} explains a misspelt name and changes nothing`, async ({ page }) => {
        await page.setContent(MARKUP);
        const component = call.split('.')[0] ?? call;
        await expect(run(page)).rejects.toThrow(
            new RegExp(`^${component} has no .*"appel".*Configured: "apple"`, 'u'),
        );
        await expect(page.getByRole('checkbox')).toBeChecked();
        await expect(page.getByRole('slider')).toHaveValue('4');
    });
}
