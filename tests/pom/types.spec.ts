// Compile-time tests: `bun run typecheck` fails if any `@ts-expect-error` stops being an error.
import { expect, test, type Locator } from '@playwright/test';
import {
    BaseComponent,
    Button,
    button,
    Carousel,
    Checkbox,
    Radio,
    Switch,
    Tab,
    createElementMap,
    createRoleMap,
    ApiClient,
    Element as SemanticElement,
    defineComponent,
    defineElement,
    definePage,
    Dialog,
    type Element,
    type ElementDescriptor,
    BaseLocator,
    BasePage,
    TextInput,
    type IPageConfig,
} from 'pw-booty-strap/pom';
import { USERS_API } from '../api/.generated/users/index.ts';

class Plain extends BasePage {
    public readonly path = '/';

    public tryApi(): unknown {
        // @ts-expect-error -- a page without an apiUrl has no api
        return this.api.baseUrl;
    }
}

class WithApi extends BasePage<{ apiUrl: string }> {
    public readonly path = '/';

    public get apiBase(): string {
        return this.api.baseUrl;
    }
}

test('page option types are enforced at compile time', ({ page }) => {
    // @ts-expect-error -- options are required when apiUrl is required
    const missing = new WithApi(page);
    expect(missing).toBeDefined();
    expect(new Plain(page).util.network).toBeDefined();
    expect(new WithApi(page, { apiUrl: 'http://x.test/' }).apiBase).toBe('http://x.test');
});

class RequiredComponent extends BaseComponent<{ heading: Locator }> {}
class OptionalComponent extends BaseComponent {}

test('component, dialog and element-map configuration is enforced at compile time', ({ page }) => {
    const root = page.getByRole('dialog');
    // @ts-expect-error -- locators are required when the declared type has required members
    const missingLocators = new RequiredComponent(root);
    expect(missingLocators).toBeDefined();
    expect(new RequiredComponent(root, { heading: root.getByRole('heading') })).toBeDefined();
    expect(new OptionalComponent(root).locators).toEqual({});

    interface ISave {
        closeButton: string;
        elements: { save: ElementDescriptor<Button> };
    }
    // @ts-expect-error -- the declared `save` element is missing from the configuration
    const missingButton = new Dialog<ISave>(root, { closeButton: 'Close' });
    expect(missingButton).toBeDefined();
    const dialog = new Dialog<ISave>(root, {
        closeButton: 'Close',
        elements: { save: button('Save') },
    });
    expect(dialog.elements.save).toBeDefined();
    expect(new Dialog(root, { closeButton: 'Close' })).toBeDefined();

    // Unannotated resolvers nested in a definition map are typed and keep the names inferable.
    const inferred = new Dialog(root, {
        closeButton: 'Close',
        elements: {
            save: button((scope) => scope.getByRole('button', { name: 'Save' })),
            summary: (scope) => scope.locator('.summary'),
        },
    });
    expect(inferred.locators.save).toBeDefined();
    expect(inferred.locators.summary).toBeDefined();
    // @ts-expect-error -- `cancel` was not configured
    const notConfigured: unknown = inferred.locators.cancel;
    expect(notConfigured).toBeUndefined();
    // @ts-expect-error -- unknown configuration keys are rejected
    expect(new Dialog(root, { closeButton: 'Close', buttns: {} })).toBeDefined();

    // @ts-expect-error -- definitions are required when the declared type has required names
    const missingElements = createElementMap<{ field: Locator }>(root);
    expect(missingElements).toBeDefined();
    expect(
        createElementMap<{ field: Locator }>(root, { field: root }).elements.field,
    ).toBeDefined();
    expect(createElementMap(root, { field: root }).elements.field).toBeDefined();
    expect(createElementMap(root)).toBeDefined();
});

test('an explicit configuration type validates every supplied entry', ({ page }) => {
    const root = page.locator('body');
    const accept = defineElement(Checkbox, 'Accept');
    interface IAccept {
        readonly [name: string]: typeof accept;
        readonly accept: typeof accept;
    }

    // @ts-expect-error -- a resolver cannot stand in for the declared Checkbox descriptor
    expect(defineComponent<IAccept>({ accept: (scope: Locator) => scope })).toBeDefined();
    const wrong = { accept: defineElement(TextInput, 'Accept') };
    // @ts-expect-error -- a TextInput descriptor is not the declared Checkbox descriptor
    expect(defineComponent<IAccept>(wrong)).toBeDefined();
    expect(
        definePage<{ path: string }, { form: IAccept }>({
            path: '/',
            // @ts-expect-error -- nor on a page
            sections: { form: wrong },
        }),
    ).toBeDefined();
    expect(
        new Dialog<{ closeButton: string; elements: { accept: typeof accept } }>(root, {
            closeButton: 'Close',
            // @ts-expect-error -- the shared component path validates entries too
            elements: { accept: root },
        }),
    ).toBeDefined();

    // Positive controls: matching values compile, and the declared classes come through.
    class Panel extends defineComponent({ accept, plain: (scope) => scope }) {}
    const checked: Checkbox = new Panel(root).accept;
    const plain: Element = new Panel(root).plain;
    const dialog = new Dialog<{ closeButton: string; elements: { accept: typeof accept } }>(root, {
        closeButton: 'Close',
        elements: { accept },
    });
    const dialogChecked: Checkbox = dialog.elements.accept;
    expect([checked, plain, dialogChecked]).toHaveLength(3);
});

test('definitions whose names might be absent are rejected or stay optional', ({ page }) => {
    const root = page.locator('body');
    type TAccept = ElementDescriptor<Checkbox>;

    // A component's optional map with named entries is rejected; narrow it first.
    const optionalMap: { closeButton: string; elements?: { accept: TAccept } } = {
        closeButton: 'Close',
    };
    // @ts-expect-error -- `elements` is optional, so `accept` might be absent at runtime
    expect(new Dialog(root, optionalMap)).toBeDefined();

    // A union is rejected, whether inferred or explicit, for parts and for sections.
    const first = { a: (scope: Locator) => scope };
    const second = { b: (scope: Locator) => scope };
    const defineEither = (either: typeof first | typeof second): readonly unknown[] => [
        // @ts-expect-error -- `either` might not have `b`, so inference cannot accept it
        defineComponent(either),
        // @ts-expect-error -- an explicit union is rejected rather than exposing `a` and `b` as definite
        defineComponent<typeof first | typeof second>(either),
        // @ts-expect-error -- a page's sections share the same boundary
        definePage({ path: '/', sections: either }),
    ];
    expect([...defineEither(first), ...defineEither(second)]).toHaveLength(6);

    // Optional parts keep their `?`: they may be undefined.
    const parts: { accept?: TAccept; help?: (scope: Locator) => { answer: number } } = {};
    class Optional extends defineComponent(parts) {}
    const optional = new Optional(root);
    // @ts-expect-error -- an optional control might be absent
    const definiteControl: Checkbox = optional.accept;
    // @ts-expect-error -- an optional component might be absent
    const definiteHelp: { answer: number } = optional.help;
    const maybeControl: Checkbox | undefined = optional.accept;
    const answer: number | undefined = optional.help?.answer;
    expect([definiteControl, definiteHelp, maybeControl, answer]).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
    ]);
    const entries: { accept?: TAccept } = {};
    const optionalMapped = createElementMap(root, entries);
    const maybeMapped: Checkbox | undefined = optionalMapped.elements.accept;
    expect(maybeMapped).toBeUndefined();

    // Open maps may stay optional: the implementation-side shape still compiles.
    expect(new Dialog<{ closeButton: string }>(root, { closeButton: 'Close' }).elements).toEqual(
        {},
    );
});

test('a possibly-absent map or api is never typed as definite', ({ page }) => {
    const root = page.locator('body');
    const accept = defineElement(Checkbox, 'Accept');

    // An optional open map with named entries mixed in keeps only its index signature.
    interface IMixed {
        readonly closeButton: string;
        readonly elements?: Record<string, typeof accept> & { accept: typeof accept };
    }
    const mixed = new Dialog<IMixed>(root, { closeButton: 'Close' });
    // @ts-expect-error -- the optional map might be absent, so `accept` is not a definite property
    const definiteAccept: Checkbox = mixed.elements.accept;
    const indexed: Checkbox | undefined = mixed.elements['accept'];
    expect([definiteAccept, indexed]).toEqual([undefined, undefined]);
    // A pure optional open map still reads through its index signature.
    const open = new Dialog<{ closeButton: string; elements?: Record<string, typeof accept> }>(
        root,
        { closeButton: 'Close', elements: { accept } },
    );
    const opened: Checkbox | undefined = open.elements['accept'];
    expect(opened).toBeInstanceOf(Checkbox);

    // A configuration widened to IPageConfig might name an api, which would win over `apiUrl`.
    const widened: IPageConfig = { path: '/', api: USERS_API };
    const widenedClass = definePage(widened);
    const fromApiUrl = (): ApiClient =>
        // @ts-expect-error -- the configured api might win, so `apiUrl` cannot type api
        new widenedClass(page, { apiUrl: 'https://ignored.pom.test' }).api;
    expect(fromApiUrl()).toBeDefined();
});

test('optional role entries keep their `?`', ({ page }) => {
    const root = page.locator('body');

    // An optional item gives an optional suffixed locator.
    const slides: { intro?: string } = {};
    const carousel = new Carousel(root, { slides });
    // @ts-expect-error -- an optional item's `<name>Slide` locator might be absent
    const definite: Locator = carousel.locators.introSlide;
    const maybe: Locator | undefined = carousel.locators.introSlide;
    expect([definite, maybe]).toEqual([undefined, undefined]);

    // Positive control: a literal entry stays definite, under its suffixed name.
    const named = new Carousel(root, { slides: { intro: '1 of 2' } });
    const intro: Locator = named.locators.introSlide;
    expect(intro).toBeDefined();
});

test('actions are only offered by the elements that support them', ({ page }) => {
    const root = page.locator('body');
    class Host extends defineComponent({ heading: (scope) => scope.getByRole('heading') }) {}
    const { heading } = new Host(root);
    // @ts-expect-error -- a plain Element cannot fill; use `heading.locator.fill` instead
    const fill: unknown = heading.fill;
    // @ts-expect-error -- a Checkbox has no selectOption
    const selectOption: unknown = new Checkbox(root).selectOption;
    // @ts-expect-error -- a Button cannot be checked
    const check: unknown = new Button(root).check;
    // @ts-expect-error -- BaseLocator no longer clears; only TextInput does
    const clear: unknown = new BaseLocator(root).clear;
    // @ts-expect-error -- Playwright cannot uncheck a radio
    const uncheck: unknown = new Radio(root).uncheck;
    expect([fill, selectOption, check, clear, uncheck]).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
    ]);

    // Positive controls: these compile; the function is never called, so nothing runs.
    const compiles = async (): Promise<void> => {
        const input = new TextInput(root);
        const box = new Checkbox(root);
        await input.fill('x');
        await input.clear();
        await box.check();
        await box.uncheck();
        await box.setChecked(true);
        await new Radio(root).check();
        await new Switch(root).uncheck();
        await new Tab(root).press('Enter');
        await heading.locator.fill('x');
    };
    expect(compiles).toBeInstanceOf(Function);
});

test('activeSlide is inferred inline, through spreads and beside slides', ({ page }) => {
    const root = page.locator('body');
    const shared = { activeSlide: (scope: Locator) => scope.locator('[data-active]') };
    const inline = new Carousel(root, {
        slides: { intro: '1 of 2' },
        activeSlide: (scope) => scope.locator('[data-active]'),
    });
    const spread = new Carousel(root, { ...shared, slides: { intro: '1 of 2' } });
    const raw = new Carousel(root, { activeSlide: root.locator('[data-active]') });
    const named = (): unknown =>
        // @ts-expect-error -- activeSlide is a locator or resolver, not an accessible name
        new Carousel(root, { activeSlide: '1 of 2' });
    const intro: Locator[] = [inline.locators.introSlide, spread.locators.introSlide];
    expect([intro, raw, named]).toHaveLength(3);
});

test('an optional api definition makes api a union the caller must narrow', ({ page }) => {
    interface IOptions {
        apiUrl: string;
        api?: typeof USERS_API;
    }
    class Optional extends BasePage<IOptions> {
        public readonly path = '/';
    }
    class Raw extends BasePage<{ apiUrl: string }> {
        public readonly path = '/';
    }
    class Generated extends BasePage<{ api: typeof USERS_API }> {
        public readonly path = '/';
    }
    const optional = new Optional(page, { apiUrl: 'https://api.pom.test' });

    // @ts-expect-error -- the definition might win, so the raw client cannot be assumed
    const viaPage: ApiClient = optional.api;
    expect(viaPage).toBeDefined();

    // Narrowing to the raw client restores its methods.
    expect(optional.api instanceof ApiClient).toBe(true);

    // Definite raw and definite generated configurations keep precise members.
    const raw: ApiClient = new Raw(page, { apiUrl: 'https://api.pom.test' }).api;
    const generated = new Generated(page, { api: USERS_API }).api;
    expect(raw).toBeInstanceOf(ApiClient);
    // @ts-expect-error -- a generated client has no raw `get`
    expect(typeof generated.get).toBe('undefined');
});

test('role and custom-factory maps expose absent definitions', ({ page }) => {
    const root = page.locator('body');
    const create = (locator: Locator): SemanticElement => new SemanticElement(locator);
    const options = { role: 'button', suffix: 'Button', create } as const;
    const maybe = ((): { save: Locator } | undefined => undefined)();

    // @ts-expect-error -- possibly-undefined definitions are rejected, not inferred as defined
    expect(createRoleMap(root, maybe, options)).toBeDefined();
    // @ts-expect-error -- the custom-factory overload rejects them as well
    expect(createElementMap(root, maybe, create)).toBeDefined();
    // With explicit names the caller states what is defined; the entries stay possibly absent.
    const stated = createRoleMap<{ save?: string }, SemanticElement, 'Button'>(
        root,
        undefined,
        options,
    );
    // @ts-expect-error -- an optional entry is an optional locator
    const statedSave: Locator = stated.locators.saveButton;
    expect(statedSave).toBeUndefined();

    // Explicitly required names cannot be given no definitions.
    const absent = (): void => {
        // @ts-expect-error -- a required name needs a definition
        createRoleMap<{ save: string }, SemanticElement, 'Button'>(root, undefined, options);
        // @ts-expect-error -- the custom-factory overload requires it too
        createElementMap<{ save: Locator }, SemanticElement>(root, undefined, create);
        // @ts-expect-error -- and so does the default-factory overload
        createElementMap<{ save: Locator }>(root, undefined);
    };
    expect(absent).toBeDefined();
    const statedElement = createElementMap<{ save?: Locator }>(root, undefined, create);
    // @ts-expect-error -- an optional entry is an optional locator
    const statedElementSave: Locator = statedElement.locators.save;
    expect(statedElementSave).toBeUndefined();

    // Definite maps, empty maps and `undefined` keep working with exact names.
    const definite = createRoleMap(root, { save: 'Save' }, options);
    const definiteLocator: Locator = definite.locators.saveButton;
    expect(definiteLocator).toBeDefined();
    expect(createRoleMap(root, {}, options).elements).toEqual({});
    expect(createRoleMap(root, undefined, options).elements).toEqual({});
    expect(createElementMap(root, { save: root }, create).elements.save).toBeDefined();
    expect(createElementMap(root, {}, create).elements).toEqual({});
});
