/**
 * A small page-object library, as a team would publish it for its other projects.
 *
 * It is compiled with `declaration: true`. TypeScript then has to name every type it infers, and it
 * can only name what `pw-booty-strap/pom` exports. An export that such a team needs, but that
 * is missing, fails with TS2883 ("cannot be named").
 */

/** What to create each component with, and the properties that hold its named parts. */
interface IComponentSample {
    readonly config: string;
    readonly parts?: readonly string[];
}

/** One sample for every component; `consumer-import.ts` checks that none is missing. */
export const COMPONENT_SAMPLES: Readonly<Record<string, IComponentSample>> = {
    Accordion: { config: 'items: { a: "A" }', parts: ['items'] },
    Alert: { config: 'dismissButton: "Dismiss"' },
    AlertDialog: { config: 'confirmButton: "Delete"' },
    Breadcrumb: { config: 'links: { a: "A" }', parts: ['links'] },
    Card: { config: 'link: "Open"' },
    Carousel: { config: 'slides: { a: "A" }' },
    CheckboxGroup: { config: 'checkboxes: { a: "A" }', parts: ['checkboxes'] },
    Combobox: { config: 'options: { a: "A" }', parts: ['options'] },
    CustomSelect: { config: 'trigger: "Size", options: { a: "A" }', parts: ['options'] },
    DatePicker: { config: 'input: "Date"' },
    Dialog: { config: 'closeButton: "Close"' },
    Drawer: { config: 'trigger: "Menu"' },
    Listbox: { config: 'options: { a: "A" }', parts: ['options'] },
    Menu: { config: 'trigger: "Actions", items: { a: "A" }', parts: ['items'] },
    Navigation: {
        config: 'links: { a: "A" }, sections: { b: "B" }',
        parts: ['links', 'sections'],
    },
    Pagination: { config: 'previous: (root) => root.locator("a")' },
    Popover: { config: 'trigger: "Help"' },
    RadioGroup: { config: 'radios: { a: "A" }', parts: ['radios'] },
    RangeSlider: { config: 'thumbs: { a: "A" }', parts: ['thumbs', 'values()'] },
    Select: { config: 'options: { a: "A" }' },
    Stepper: { config: 'steps: { a: "A" }' },
    Table: { config: 'columns: { a: "A" }', parts: ['columns'] },
    Tabs: { config: 'tabs: { a: "A" }', parts: ['tabs'] },
    TextField: { config: 'error: (root) => root.locator("p")' },
    Toast: { config: 'title: (root) => root.locator("b")' },
    Tooltip: { config: 'trigger: "Help"' },
    TreeView: { config: 'items: { a: "A" }', parts: ['items'] },
};

/** Creates one component from an object literal, and once more from the type of its options. */
const componentSource = ([name, { config, parts = [] }]: [string, IComponentSample]): string => `
export const make${name} = (root: Locator) => {
    const made = new pom.${name}(root, { ${config}, elements: { extra: pom.button("Extra") } });
    return [made, made.locators, made.elements, ${parts.map((part) => `made.${part}`).join(', ')}] as const;
};
export type T${name}Options = ConstructorParameters<typeof pom.${name}>[1];
export const make${name}With = (root: Locator, options: T${name}Options) => new pom.${name}(root, options);
`;

/** The library's source. Nothing in it has a type annotation that inference could supply. */
export const PAGE_OBJECT_LIBRARY = `import type { Locator, Page } from "@playwright/test";
import * as pom from "pw-booty-strap/pom";

const BASKET = { closeButton: "Close", elements: { checkout: pom.link("Checkout") } };

export class BasketDialog extends pom.Dialog<typeof BASKET> {
    public constructor(root: Locator) {
        super(root, BASKET);
    }
}

export class Header extends pom.defineComponent({
    title: (root) => root.getByRole("heading"),
    save: pom.button("Save"),
}) {}

export class ShopPage extends pom.definePage({
    path: "/",
    sections: {
        header: { search: pom.textInput("Search"), title: (root) => root.locator("h1") },
        basket: (root) => new BasketDialog(root.getByRole("dialog")),
    },
}) {
    public parts() {
        return [this.header, this.basket.elements, this.basket.locators, this.util, this.root] as const;
    }
}

export const checkOut = (basket: ShopPage["basket"]) => basket.elements.checkout.click();
export const TablePage = pom.definePage({ path: "/table", sections: { main: { save: pom.button("Save") } } });
export const elementMap = (page: Page) => pom.createElementMap(page.locator("form"), { save: pom.button("Save") });
export const roleMap = (page: Page) => pom.createRoleMap(page.locator("nav"), { home: "Home" }, { role: "link", suffix: "Link", create: (locator) => new pom.Link(locator) });

export const test = pom.test.extend<{ shop: ShopPage }>({
    shop: async ({ web }, use) => {
        await use(await web.open(ShopPage));
    },
});
${Object.entries(COMPONENT_SAMPLES).map(componentSource).join('')}`;
