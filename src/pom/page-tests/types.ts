// The types of `page-data.ts`, where users say what generated UI tests cannot know.

import type { Locator, Page, TestType } from '@playwright/test';
import type { TTag } from '../../tags.ts';
import type { IAccessibilityOptions } from '../accessibility/index.ts';
import type { WebFixture } from '../fixtures/index.ts';
import type { ILighthouseOptions } from '../lighthouse/index.ts';
import type { BasePage } from '../templates/BasePage.ts';

/**
 * The page objects of a project: everything that `tests/pages/index.ts` exports.
 *
 * @public
 */
export type TPageModule = Readonly<Record<string, unknown>>;

/**
 * The page object that a class makes, or `never` for anything else.
 *
 * @typeParam TClass - What a module exports.
 *
 * @public
 */
export type TPageOf<TClass> = TClass extends new (page: Page) => infer TPage
    ? TPage extends BasePage
        ? TPage
        : never
    : never;

/**
 * The names of the page objects in a module.
 *
 * @typeParam TPages - The module.
 *
 * @public
 */
export type TPageNameOf<TPages> = {
    [TName in keyof TPages]: [TPageOf<TPages[TName]>] extends [never] ? never : TName;
}[keyof TPages] &
    string;

/**
 * The names of a page's parts: `section.part`, or the name of a section that is one component.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TPagePartName<TPage> = {
    [TName in Exclude<keyof TPage, keyof BasePage> & string]: TPage[TName] extends
        Locator | ((...args: never) => unknown)
        ? never
        : TPage[TName] extends {
                /** The outermost element of a component. */
                readonly root: Locator;
            }
          ? TName
          : TPage[TName] extends object
            ? `${TName}.${keyof TPage[TName] & string}`
            : never;
}[Exclude<keyof TPage, keyof BasePage> & string];

/**
 * A record that a page shows: an item of the endpoint that the page names.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TPageRecord<TPage> = TPage extends {
    /** The client of the page's endpoint. */
    readonly api: {
        /** Finds items of the endpoint. */
        readonly filterBy: (...args: never) => Promise<readonly (infer TRecord)[]>;
    };
}
    ? TRecord
    : never;

/**
 * The fixtures of a `test`.
 *
 * @typeParam TTest - The type of the `test`.
 *
 * @public
 */
export type TFixturesOf<TTest> =
    TTest extends TestType<infer TFixtures, infer TWorkerFixtures>
        ? TFixtures & TWorkerFixtures
        : never;

/**
 * What the functions in `page-data.ts` receive: `web`, and `api` when the project has typed APIs.
 *
 * @typeParam TTest - The type of the project's `test`.
 *
 * @public
 */
export type TPageFixtures<TTest> = Pick<
    TFixturesOf<TTest>,
    Extract<keyof TFixturesOf<TTest>, 'api' | 'web'>
>;

/**
 * What a page object can say about its API in `page-data.ts`.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export interface IPageApiData<TPage extends BasePage> {
    /** The part that tells the visitor that the page's data could not be loaded. */
    readonly whenApiFails?: TPagePartName<TPage>;
    /** The part that tells the visitor that there is nothing to show, when the list is empty. */
    readonly whenEmpty?: TPagePartName<TPage>;
    /**
     * Finds a record that was just created on the page, for instance by searching for it. Without
     * it, the test looks for the first text of the record that is unique, such as its name.
     */
    readonly findRecord?: (page: TPage, record: TPageRecord<TPage>) => Locator | Promise<Locator>;
}

/**
 * What `page-data.ts` can say about one page object.
 *
 * @typeParam TPage - The page object.
 * @typeParam TTest - The type of the project's `test`.
 *
 * @public
 */
export type TPageSettings<TPage extends BasePage, TTest> = {
    /**
     * The parts that are not visible when the page has just opened, such as dialogs and messages.
     */
    readonly hiddenAtFirst?: readonly TPagePartName<TPage>[];
    /** Opens the page, when its address alone is not enough. */
    readonly open?: (fixtures: TPageFixtures<TTest>) => Promise<TPage>;
    /** Settings for the accessibility test of this page, or `false` to skip it. */
    readonly accessibility?: IAccessibilityOptions | false;
    /** Settings for the Lighthouse test of this page, or `false` to skip it. */
    readonly lighthouse?: ILighthouseOptions | false;
    /** Tags to add to every generated test of the page, such as those of your own `tests/tags.ts`. */
    readonly tags?: readonly TTag[];
    /** Tests to skip, as their full title and the reason. */
    readonly skip?: Readonly<Record<string, string>>;
} & ('identity' extends keyof TFixturesOf<TTest>
    ? {
          /** Who opens the page, when that is not the default. They sign in once for all tests. */
          readonly identity?: TFixturesOf<TTest>['identity'];
      }
    : object) &
    ([TPageRecord<TPage>] extends [never] ? object : IPageApiData<TPage>);

/**
 * What generated UI tests cannot know, by page object. The type of `PAGE_DATA` in `page-data.ts`.
 *
 * @example
 * ```ts
 * export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
 *     ShopPage: {
 *         hiddenAtFirst: ['catalogue.loadError', 'basket'],
 *         whenApiFails: 'catalogue.loadError',
 *         whenEmpty: 'catalogue.noMatches',
 *     },
 *     ParcelsPage: { identity: { ui: 'courier' } },
 * };
 * ```
 *
 * @typeParam TPages - The page objects, `typeof pages`.
 * @typeParam TTest - The type of the project's `test`.
 *
 * @public
 */
export type TPageData<TPages, TTest> = {
    readonly [TName in TPageNameOf<TPages>]?: TPageSettings<TPageOf<TPages[TName]>, TTest>;
};

/**
 * What {@link TPageSettings} holds, before it is known for which page.
 *
 * @typeParam TIdentity - Who can open the page, in a project that has identities.
 *
 * @public
 */
export interface IAnyPageSettings<TIdentity = unknown> {
    /** The parts that are not visible at first. */
    readonly hiddenAtFirst?: readonly string[];
    /** The part that reports a failure of the API. */
    readonly whenApiFails?: string;
    /** The part that says that there is nothing to show. */
    readonly whenEmpty?: string;
    /** Finds a record on the page. */
    readonly findRecord?: (page: never, record: never) => Locator | Promise<Locator>;
    /** Opens the page. */
    readonly open?: (fixtures: never) => Promise<BasePage>;
    /** Settings for the accessibility test. */
    readonly accessibility?: IAccessibilityOptions | false;
    /** Settings for the Lighthouse test. */
    readonly lighthouse?: ILighthouseOptions | false;
    /** Who opens the page. */
    readonly identity?: TIdentity;
    /** Tags to add. */
    readonly tags?: readonly TTag[];
    /** Tests to skip. */
    readonly skip?: Readonly<Record<string, string>>;
}

/**
 * What a generated UI test hands on from its own fixtures.
 *
 * @public
 */
export interface IPageTestFixtures {
    /** Creates and opens page objects. */
    readonly web: WebFixture;
    /** The typed clients, in a project that has them. */
    readonly api?: unknown;
}
