// The types of `page-data.ts`, where users say what generated UI tests cannot know.

import type { Locator, TestType } from '@playwright/test';
import type { TTag } from '../../tags.ts';
import type { IAccessibilityOptions } from '../accessibility/index.ts';
import type { BaseComponent } from '../base/BaseComponent.ts';
import type { WITHIN_PARTS } from '../base/within.ts';
import type { WebFixture } from '../fixtures/index.ts';
import type { ILighthouseOptions, TLighthouseDevice } from '../lighthouse/index.ts';
import type { BasePage } from '../templates/BasePage.ts';
import type { TIsDefinedPage } from '../templates/types.ts';
import type { TPageClass } from './page-class.ts';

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
export type TPageOf<TClass> = TClass extends TPageClass<infer TPage> ? TPage : never;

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
 * The names of the parts of a page that `definePage` made: `section.part` for the parts of a group,
 * and `section` for a section with its own locator.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TSectionPartName<TPage> = {
    [TName in Exclude<keyof TPage, keyof BasePage> & string]: TPage[TName] extends
        | Locator
        | ((...args: never) => unknown)
        ? never
        : TPage[TName] extends {
                /** The outermost element of a component. */
                readonly root: Locator;
            }
          ? TPage[TName] extends {
                /** The scoped section's named parts. @internal */
                readonly [WITHIN_PARTS]: readonly string[];
            }
              ? TName | `${TName}.${Exclude<keyof TPage[TName], keyof BaseComponent> & string}`
              : TName
          : TPage[TName] extends object
            ? `${TName}.${keyof TPage[TName] & string}`
            : never;
}[Exclude<keyof TPage, keyof BasePage> & string];

/**
 * An element, or a component that has one.
 *
 * @public
 */
export type TPageElement =
    | Locator
    | {
          /** The outermost element of a component. */
          readonly root: Locator;
      }
    | {
          /** The element. */
          readonly locator: Locator;
      };

/**
 * The names of the fields that hold an element or a component.
 *
 * @typeParam TParent - The object with the fields.
 *
 * @public
 */
export type TElementName<TParent> = {
    [TName in keyof TParent & string]: TParent[TName] extends TPageElement ? TName : never;
}[keyof TParent & string];

/**
 * The names of the parts of a page that is written by hand: `field`, or `field.part` for a field that
 * holds several.
 *
 * @remarks
 * It takes any other name too, because a private field is a part, and no type can name it.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TFieldPartName<TPage> =
    | {
          [TName in Exclude<keyof TPage, keyof BasePage> &
              string]: TPage[TName] extends TPageElement
              ? TName
              : TPage[TName] extends (...args: never) => unknown
                ? never
                : TPage[TName] extends object
                  ? `${TName}.${TElementName<TPage[TName]>}`
                  : never;
      }[Exclude<keyof TPage, keyof BasePage> & string]
    | (string & Record<never, never>);

/**
 * The names of a page's parts.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export type TPagePartName<TPage> =
    TIsDefinedPage<TPage> extends true ? TSectionPartName<TPage> : TFieldPartName<TPage>;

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
 * What `page-data.ts` can say about the data that a page shows.
 *
 * @typeParam TPart - The names of the page's parts. Any name, until it is known for which page.
 *
 * @public
 */
export interface IPageDataSource<TPart extends string = string> {
    /**
     * The address that the page asks for its data, such as `/api/products`, when its page object
     * names no `endpoint`, or when the browser asks somewhere else. A `{name}` stands for any value.
     */
    readonly dataFrom?: string;
    /** The part that tells the visitor that the page's data could not be loaded. */
    readonly whenApiFails?: TPart;
    /** The part that tells the visitor that there is nothing to show, when the list is empty. */
    readonly whenEmpty?: TPart;
}

/**
 * What a page object with a typed API can say about it in `page-data.ts`.
 *
 * @typeParam TPage - The page object.
 *
 * @public
 */
export interface IPageApiData<TPage extends object> extends IPageDataSource<TPagePartName<TPage>> {
    /**
     * Finds a record that was just created on the page, for instance by searching for it. Without
     * it, the test looks for the first text of the record that is unique, such as its name.
     */
    readonly findRecord?: (page: TPage, record: TPageRecord<TPage>) => Locator | Promise<Locator>;
}

/**
 * The title of a generated test of a page. A report shows it after the name of the page object. The
 * numbers that a test needs follow it in brackets, as in `fits on a small screen (320 pixels wide)`.
 * They come from your settings, so they are no part of it.
 *
 * @public
 */
export type TPageTestTitle =
    | 'can be used with only a keyboard'
    | 'fits on a small screen'
    | 'has no accessibility problems'
    | 'names the missing fields when its form is empty'
    | 'needs a sign-in'
    | 'opens and shows its parts'
    | 'opens'
    | 'shows a message when its API fails'
    | 'shows a message when its list is empty'
    | `meets its minimum Lighthouse scores on ${TLighthouseDevice}`
    | `shows a new record of ${string}`;

/**
 * What to leave out of the keyboard test of a page.
 *
 * @typeParam TPart - The names of the page's parts. Any name, until it is known for which page.
 *
 * @public
 */
export interface IPageKeyboardOptions<TPart extends string = string> {
    /** The parts that need no Tab key, because the keyboard has another way to do the same. */
    readonly ignore: readonly TPart[];
}

/**
 * How to send the form of a page, and what a visitor must fill in first.
 *
 * @typeParam TPart - The names of the page's parts. Any name, until it is known for which page.
 *
 * @public
 */
export interface IPageFormOptions<TPart extends string = string> {
    /** The button that sends the form. */
    readonly submit: TPart;
    /** The fields that must be filled in: at least one. */
    readonly required: readonly [TPart, ...TPart[]];
}

/**
 * What `page-data.ts` can say about any page object, whatever data it has. A new setting goes here:
 * {@link TPageSettings} and {@link IAnyPageSettings} both have it from here.
 *
 * @typeParam TPart - The names of the page's parts. Any name, until it is known for which page.
 *
 * @public
 */
export interface IPageOptions<TPart extends string = string> {
    /**
     * The parts that are not visible when the page has just opened, such as dialogs and messages.
     */
    readonly hiddenAtFirst?: readonly TPart[];
    /**
     * What somebody without a sign-in must not see: `true` for the whole page, or a list of its parts.
     * `false` says that the page is meant for everybody.
     */
    readonly needsSignIn?: boolean | readonly TPart[];
    /** Settings for the accessibility test of this page, or `false` to skip it. */
    readonly accessibility?: IAccessibilityOptions | false;
    /** Settings for the Lighthouse tests of this page, or `false` to skip them. */
    readonly lighthouse?: ILighthouseOptions | false;
    /** Whether to test that this page does not scroll sideways on a small screen. Defaults to `true`. */
    readonly smallScreens?: boolean;
    /**
     * Whether to test that the parts of this page can be reached with the Tab key, or the parts that
     * need not be: `{ ignore: ['search.clear'] }`. Defaults to `true`.
     */
    readonly keyboard?: boolean | IPageKeyboardOptions<TPart>;
    /**
     * Asks for a test that sends the form of this page while it is empty, and checks that each missing
     * field says so: `{ submit: 'form.signIn', required: ['form.email'] }`. It presses that button, so use
     * a test environment. Run `generate-ui` again after adding it.
     */
    readonly form?: IPageFormOptions<TPart>;
    /** Whether to check the links and images of this page. Defaults to `true`. */
    readonly links?: boolean;
    /** Tags to add to every generated test of the page, such as those of your own `tests/tags.ts`. */
    readonly tags?: readonly TTag[];
    /** Tests to skip, as their title without the numbers in brackets, and the reason. */
    readonly skip?: Readonly<Partial<Record<TPageTestTitle, string>>>;
}

/**
 * What `page-data.ts` can say about one page object.
 *
 * @typeParam TPage - The page object.
 * @typeParam TTest - The type of the project's `test`.
 *
 * @public
 */
export type TPageSettings<TPage extends object, TTest> = {
    /** Opens the page, when its address alone is not enough. */
    readonly open?: (fixtures: TPageFixtures<TTest>) => Promise<TPage>;
} & IPageOptions<TPagePartName<TPage>> &
    ('identity' extends keyof TFixturesOf<TTest>
        ? {
              /** Who opens the page, when that is not the default. They sign in once for all tests. */
              readonly identity?: TFixturesOf<TTest>['identity'];
          }
        : object) &
    ([TPageRecord<TPage>] extends [never]
        ? IPageDataSource<TPagePartName<TPage>>
        : IPageApiData<TPage>);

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
export interface IAnyPageSettings<TIdentity = unknown> extends IPageOptions, IPageDataSource {
    /** Finds a record on the page. */
    readonly findRecord?: (page: never, record: never) => Locator | Promise<Locator>;
    /** Opens the page. */
    readonly open?: (fixtures: never) => Promise<object>;
    /** Who opens the page. */
    readonly identity?: TIdentity;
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
