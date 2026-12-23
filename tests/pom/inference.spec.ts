import { expect, test, type Locator } from '@playwright/test';
import { Accordion } from '../../src/pom/organisms/accordion/index.ts';
import { Alert } from '../../src/pom/molecules/alert/index.ts';
import { Drawer } from '../../src/pom/organisms/drawer/index.ts';
import { Menu } from '../../src/pom/organisms/menu/index.ts';
import { Tabs } from '../../src/pom/organisms/tabs/index.ts';
import { Listbox, type IListboxConfig } from '../../src/pom/molecules/listbox/index.ts';
import { BaseComponent, createExtraElements, defineComponent } from '../../src/pom/base/index.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TInferableConfig,
    TRootOnly,
    TUnknownOption,
    TUnnamedConfig,
} from '../../src/pom/base/index.ts';
import { button, checkbox } from '../../src/pom/atoms/index.ts';
import type { Button, Checkbox, Element, ElementDescriptor } from '../../src/pom/atoms/index.ts';
import type { TElementInstances, TElementLocators } from '../../src/pom/atoms/types.ts';
import { definePage } from '../../src/pom/templates/define-page.ts';

test('nested resolvers infer without annotations, and names come through', ({ page }) => {
    const root = page.locator('body');
    const accordion = new Accordion(root, {
        items: { one: 'One' },
        panels: { one: (scope) => scope.locator('p') },
        elements: { note: (scope) => scope.locator('i') },
    });
    const alert = new Alert(root, {
        elements: {
            undo: button((scope) => scope.locator('b')),
            note: (scope) => scope.locator('i'),
        },
    });
    const drawer = new Drawer(root, {
        elements: { go: (scope) => scope.locator('b'), note: (scope) => scope.locator('i') },
    });
    const menu = new Menu(root, {
        trigger: 'Actions',
        items: { edit: 'Edit' },
        checkItems: { wrap: 'Wrap' },
        radioItems: { small: 'Small' },
        elements: { note: (scope) => scope.locator('i') },
    });
    const tabs = new Tabs(root, {
        tabs: { profile: 'Profile' },
        elements: { note: (scope) => scope.locator('i') },
    });

    expect(accordion.locators.note).toBeDefined();
    expect(alert.locators.undo).toBeDefined();
    expect(drawer.locators.go).toBeDefined();
    expect(menu.items.edit).toBeDefined();
    expect(tabs.tabs.profile).toBeDefined();
    // @ts-expect-error -- unknown configuration keys are rejected
    expect(new Tabs(root, { tabs: { a: 'A' }, elemnts: {} })).toBeDefined();
});

test('inline configurations infer descriptors, resolvers and nested components', ({ page }) => {
    const root = page.locator('body');
    class Form extends defineComponent({
        save: button('Save'),
        accept: checkbox('Accept'),
        note: (scope) => scope.locator('i'),
        tabs: (scope) =>
            new Tabs(scope, {
                tabs: { profile: 'Profile' },
                elements: { hint: (inner) => inner.locator('u') },
            }),
    }) {}
    const form = new Form(root);
    const accept: Checkbox = form.accept;
    const note: Element = form.note;
    const save: Button = form.save;
    const hint: Element = form.tabs.elements.hint;
    expect([accept, note, save, hint, form.tabs.tabs.profile]).toHaveLength(5);

    class Home extends definePage({
        path: '/',
        sections: {
            login: {
                remember: checkbox('Remember me'),
                note: (scope) => scope.locator('i'),
                inner: (scope) => new Form(scope),
            },
            form: (scope) => new Form(scope),
        },
    }) {}
    const home = new Home(page);
    const remember: Checkbox = home.login.remember;
    const direct: Checkbox = home.form.accept;
    const nested: Checkbox = home.login.inner.accept;
    const names: TSame<keyof typeof home.login, 'remember' | 'note' | 'inner'> = true;
    expect([remember, direct, nested, names]).toHaveLength(4);
    // @ts-expect-error -- `missing` was not configured
    const missing: unknown = home.login.missing;
    expect(missing).toBeUndefined();
});

/** Accepts only `true`: a type-level equality check that names both sides when it fails. */
type TSame<TActual, TExpected> = [TActual, TExpected] extends [TExpected, TActual] ? true : false;

/** A component whose options are all optional, built from the shared pieces. */
class Banner<
    TConfig extends IElementsConfig = TUnnamedConfig<IElementsConfig>,
> extends BaseComponent<TElementLocators<TConfigElements<TConfig>>> {
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    public constructor(root: TRootOnly<TConfig>);
    public constructor(root: Locator, config: TInferableConfig<TConfig, IElementsConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IElementsConfig, IElementsConfig> = {},
    ) {
        const extra = createExtraElements<TConfig>(root, config);
        super(root, extra.locators);
        this.elements = extra.elements;
    }
}

test('a component whose options are all optional needs no configuration', async ({ page }) => {
    const root = page.locator('body');
    const bare = new Banner(root);
    const noNames: TSame<keyof typeof bare.elements, never> = true;
    const noLocators: TSame<keyof typeof bare.locators, never> = true;
    // @ts-expect-error -- `undo` was never configured
    const missing: unknown = bare.elements.undo;
    expect([noNames, noLocators, missing]).toEqual([true, true, undefined]);

    const named = await test.step('inside a callback', () =>
        new Banner(root, {
            elements: {
                undo: button((scope) => scope.locator('b')),
                close: button(/close/iu),
                note: (scope) => scope.locator('i'),
            },
        }));

    const names: TSame<keyof typeof named.elements, 'undo' | 'close' | 'note'> = true;
    const locators: TSame<keyof typeof named.locators, 'undo' | 'close' | 'note'> = true;
    expect([names, locators]).toEqual([true, true]);
    expect(named.elements.undo).toBeDefined();

    class Host extends defineComponent({ banner: (scope) => new Banner(scope) }) {}
    const nested: TSame<keyof Host['banner']['elements'], never> = true;
    expect(nested).toBe(true);

    interface INamed {
        elements: { undo: ElementDescriptor<Button> };
    }
    // @ts-expect-error -- the declared `undo` element needs a configuration
    expect(new Banner<INamed>(root)).toBeDefined();
    // @ts-expect-error -- the declared `elements` map is missing
    expect(new Banner<INamed>(root, {})).toBeDefined();
    expect(
        new Banner<INamed>(root, { elements: { undo: button('Undo') } }).elements.undo,
    ).toBeDefined();
});

test('an unknown option is named in the compiler error', ({ page }) => {
    const root = page.locator('body');
    type TTypo = TInferableConfig<{ options: { a: string }; element: object }, IListboxConfig>;
    const message: TSame<TTypo['element'], TUnknownOption<'element'>> = true;
    const text: TUnknownOption<'element'> =
        'Unknown option "element". Check its spelling, or remove it.';
    expect([message, text]).toHaveLength(2);
    // @ts-expect-error -- `element` should be `elements`
    expect(new Listbox(root, { options: { a: 'A' }, element: {} })).toBeDefined();
    // @ts-expect-error -- `element` should be `elements`
    expect(new Banner(root, { element: { undo: root } })).toBeDefined();
    // @ts-expect-error -- a known option beside the unknown one does not hide it
    expect(new Banner(root, { elements: {}, element: { undo: root } })).toBeDefined();
});

test('names infer inline, in callbacks and beside regular expressions', async ({ page }) => {
    const root = page.locator('body');

    const listbox = await test.step('inside a callback', () =>
        new Listbox(root, {
            options: { small: 'Small', large: /large/iu, other: (scope) => scope.locator('b') },
            elements: { note: (scope) => scope.locator('i') },
        }));

    const options: TSame<keyof typeof listbox.options, 'small' | 'large' | 'other'> = true;
    const selected: TSame<
        Awaited<ReturnType<typeof listbox.selectedNames>>,
        ('small' | 'large' | 'other')[]
    > = true;
    const locators: TSame<
        keyof typeof listbox.locators,
        'listbox' | 'smallOption' | 'largeOption' | 'otherOption' | 'note'
    > = true;
    expect([options, selected, locators]).toEqual([true, true, true]);
    const typo = async (): Promise<void> => {
        // @ts-expect-error -- `medium` was not configured
        await listbox.expectSelected('medium');
        // @ts-expect-error -- `medium` was not configured
        await listbox.expectSelected(['small', 'medium']);
        await listbox.expectSelected(['small', 'large'], { timeout: 100 });
    };
    expect(typo).toBeInstanceOf(Function);
});
