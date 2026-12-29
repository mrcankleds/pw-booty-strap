import type { Locator, Page } from '@playwright/test';
import type { TApiReference } from '../../api/types/index.ts';
import { ElementDescriptor } from '../atoms/index.ts';
import { assertFreeNames, createParts } from '../base/index.ts';
import { isLocator } from '../locator-options.ts';
import type { IBasePageOptions } from '../utilities/index.ts';
import { BasePage } from './BasePage.ts';
import type {
    IPageConfig,
    TDefinedPageClass,
    TNoSections,
    TPageConfigApi,
    TPageConfigArgument,
    TPageSection,
    TPageSections,
} from './types.ts';

/**
 * Where a class made by {@link definePage} keeps its configuration. A registered symbol, because a
 * project may load two copies of this package.
 */
const PAGE_CONFIG = Symbol.for('pw-booty-strap.page-config');

/** What {@link definePage} was given. */
type TKeptConfig = IPageConfig & {
    /** The page's sections. */
    readonly sections?: TPageSections;
};

/**
 * Reads what {@link definePage} was given for a page object class.
 *
 * @param pageClass - The class, or one that extends it.
 * @returns The configuration, or `undefined` for a class that `definePage` did not make.
 * @internal
 */
export function pageConfigOf(pageClass: object): TKeptConfig | undefined {
    // Only `definePage` writes under this symbol.
    return Reflect.get(pageClass, PAGE_CONFIG) as TKeptConfig | undefined;
}

/**
 * Merges the configured API into the options given to the constructor; the configured one wins,
 * together with its endpoint and filter mode.
 *
 * @param options - The options passed to the page's constructor, if any.
 * @param config - The page configuration.
 * @returns The options for {@link BasePage}.
 */
function withConfiguredApi(
    options: IBasePageOptions | undefined,
    config: Pick<IPageConfig, 'api' | 'endpoint' | 'filter'>,
): IBasePageOptions | undefined {
    const { api, endpoint, filter } = config;
    if (api === undefined && endpoint === undefined) {
        return options;
    }
    return {
        ...(options?.apiUrl === undefined ? {} : { apiUrl: options.apiUrl }),
        ...(api === undefined ? {} : { api }),
        ...(endpoint === undefined ? {} : { endpoint }),
        ...(filter === undefined ? {} : { filter }),
    };
}

/**
 * Builds one section of a page.
 *
 * @param root - The page's root.
 * @param section - The group of parts, or the function that builds a component.
 * @param name - The section's name, for the error message.
 * @returns The group's parts, or the component.
 * @throws `TypeError` If the section is a single locator or control, which belongs in a group.
 */
function createSection(root: Locator, section: TPageSection, name: string): object {
    if (typeof section === 'function') {
        const component = section(root);
        if (!isLocator(component)) {
            return component;
        }
    } else if (!(section instanceof ElementDescriptor)) {
        return createParts(root, section);
    }
    throw new TypeError(
        `The section "${name}" must be a group of parts or a component. Put a single control or locator in a group: { ${name}: { … } }.`,
    );
}

/**
 * Creates a page object class from a description: where the page lives, and what is on it.
 *
 * @remarks
 * Group what is on the page by area, using the names your team already uses, such as `header`, `form`
 * or `basket`. Each section becomes a property of the page: `login.form.email`. A section is either a
 * group of parts, in any mix (see {@link TPart}), or one function that builds a whole component.
 *
 * The parts of a plain group are looked up in the whole page. Use {@link within} to look inside one
 * container, or make a component to reuse the same group across pages.
 *
 * Names and types are inferred, so an unknown name is a compile error. A section cannot have a name
 * that every page already uses, such as `goto` or `api`. Extend the class to add the page's own
 * actions and checks; a hand-written {@link BasePage} subclass is still there for anything that does
 * not fit.
 *
 * Everything is built once, when the page object is created. Locators are lazy, so nothing is looked
 * up until a test uses it.
 *
 * The returned class is generic in the constructor options, so `new Screen(page, { apiUrl })`
 * has a typed `api`. A plain `class X extends definePage(...)` keeps the default options
 * (its `api` stays untyped); extend `definePage(...)<{ apiUrl: string }>` to type it.
 *
 * @example
 * ```ts
 * import { Dialog, button, definePage, textInput } from 'pw-booty-strap/pom';
 *
 * export class LoginPage extends definePage({
 *     path: '/login',
 *     sections: {
 *         form: {
 *             email: textInput('Email'),
 *             password: textInput('Password'),
 *             submit: button('Sign in'),
 *         },
 *         cookies: (root) =>
 *             new Dialog(root.getByRole('dialog'), {
 *                 closeButton: 'Close',
 *                 elements: { accept: button('Accept all') },
 *             }),
 *     },
 * }) {
 *     public async signIn(email: string, password: string): Promise<void> {
 *         await this.form.email.fill(email);
 *         await this.form.password.fill(password);
 *         await this.form.submit.click();
 *     }
 * }
 *
 * const login = await web.open(LoginPage);
 * await login.cookies.elements.accept.click();
 * await login.signIn('ada@example.com', 'demo-password');
 * ```
 *
 * @typeParam TConfig - The page's options, inferred from `config`.
 * @typeParam TSections - The page's sections, inferred from `config`.
 * @typeParam TApi - The API that the configuration names; leave it to be inferred.
 * @param config - The page's path, its optional API and endpoint, and its sections.
 * @returns A page object class to extend (or to use as it is).
 * @throws When the page object is created, if a section has a name that the page already uses.
 * @public
 */
export function definePage<
    TConfig extends IPageConfig,
    TSections extends TPageSections = TNoSections,
    TApi extends TApiReference = TPageConfigApi<TConfig>,
>(config: TPageConfigArgument<TConfig, TSections, TApi>): TDefinedPageClass<TConfig, TSections> {
    // The argument type swaps a taken name for a message, so an accepted value is `TPageSections`.
    const sections = Object.entries((config.sections ?? {}) as TPageSections);
    const pageClass = class DefinedPage extends BasePage {
        /** The configured path; a subclass may still override it. */
        public readonly path: string = config.path;

        /**
         * Creates the page object and builds its sections.
         *
         * @param page - The Playwright page, usually from the `page` test fixture.
         * @param options - Extra page options, such as an `apiUrl`.
         */
        public constructor(page: Page, options?: IBasePageOptions) {
            super(page, withConfiguredApi(options, config));
            assertFreeNames(
                this,
                sections.map(([name]) => name),
            );
            for (const [name, section] of sections) {
                Object.assign(this, { [name]: createSection(this.root, section, name) });
            }
        }
    } as TDefinedPageClass<TConfig, TSections>;
    // For the generated UI tests. Out of sight, because it is not part of the class's own type.
    return Object.defineProperty(pageClass, PAGE_CONFIG, { value: config });
}
