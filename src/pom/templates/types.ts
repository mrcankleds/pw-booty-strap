import type { Page } from '@playwright/test';
import type { TApiReference, TEndpointOf, TFilterMode } from '../../api/types/index.ts';
import type {
    TFreeNames,
    TInferableConfig,
    TPartFactory,
    TPartInstances,
    TParts,
} from '../base/index.ts';
import type { IBasePageOptions, TPageApi } from '../utilities/index.ts';
import type { BasePage, TBasePageArgs } from './BasePage.ts';

/** Marks the type of a page that {@link definePage} made. It holds nothing, and is not there at run time. */
declare const DEFINED_PAGE: unique symbol;

/**
 * Tells a page that {@link definePage} made from one that is written by hand, whose private fields no
 * type can name. Only TypeScript sees it.
 *
 * @public
 */
export interface IDefinedPageMark {
    /** Never set. */
    readonly [DEFINED_PAGE]?: never;
}

/**
 * What a function that builds a whole section returns: a component. A single locator is not one; put
 * it in a group.
 *
 * @public
 */
export type TSectionComponent = object & {
    /** Only a locator has this, so this rejects a locator. */
    readonly getByRole?: never;
};

/**
 * One section of a page: a group of named parts, a group scoped by {@link within}, or a function
 * that builds one component.
 *
 * @example
 * ```ts
 * const form = { email: textInput('Email'), submit: button('Sign in') };
 * const basket = (root: Locator) => new Dialog(root.getByRole('dialog'), { closeButton: 'Close' });
 * ```
 *
 * @public
 */
export type TPageSection = TParts | TPartFactory<TSectionComponent>;

/**
 * A page's sections, by name.
 *
 * @public
 */
export type TPageSections = Readonly<Record<string, TPageSection>>;

/**
 * The sections of a page that describes none.
 *
 * @public
 */
// eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type -- empty on purpose: a page with no sections has no names
export type TNoSections = Readonly<Record<never, never>>;

/**
 * What a page's sections become, under the same names: each group's parts, or the component.
 *
 * @typeParam TSections - The page's sections.
 * @public
 */
export type TPageSectionInstances<TSections> = {
    readonly [TName in keyof TSections]: TSections[TName] extends TPartFactory<infer TComponent>
        ? TComponent
        : TPartInstances<TSections[TName]>;
};

/**
 * The names every page already uses, which its sections cannot have.
 *
 * @public
 */
export type TPageName = keyof BasePage | 'constructor' | 'then';

/**
 * The options that {@link definePage} accepts besides `sections`.
 *
 * @public
 */
export interface IPageConfig {
    /** Where the page lives. Relative paths are resolved against the `baseURL` in the Playwright config. */
    readonly path: string;
    /** A generated API, by slug or definition, which becomes the page's typed `api`. */
    readonly api?: TApiReference;
    /**
     * One endpoint of `api`, by its path in the schema, such as `"/users"`: the page's `api` then
     * has just that endpoint's methods. It is unrelated to the page's own `path`.
     */
    readonly endpoint?: string;
    /**
     * How `filterBy` finds its matches on `endpoint`.
     *
     * @defaultValue The API's `filter` from `playwright.config.ts`.
     */
    readonly filter?: TFilterMode;
}

/**
 * The API that a page configuration names: `never` when it names none, and any API when the
 * configuration is widened to {@link IPageConfig}.
 *
 * @typeParam TConfig - The page configuration.
 * @public
 */
export type TPageConfigApi<TConfig extends IPageConfig> = TConfig extends {
    /** The API that the configuration names. */
    readonly api: infer TApi extends TApiReference;
}
    ? TApi
    : string extends TConfig['endpoint']
      ? TApiReference
      : never;

/**
 * Checks a page configuration's `endpoint` against the API it names, which is also what completes
 * the endpoint's path in an editor.
 *
 * @remarks
 * Without an `api` there is nothing to check a path against, so naming one is an error. A
 * configuration widened to {@link IPageConfig} is accepted; it is checked when the page is created.
 *
 * `TApi` is inferred from the `api` property itself rather than read from `TConfig`, because
 * TypeScript has not settled `TConfig` while an editor completes one of its properties.
 *
 * @typeParam TConfig - The page configuration.
 * @typeParam TApi - The API that it names.
 * @public
 */
export interface IPageEndpointCheck<TConfig extends IPageConfig, TApi extends TApiReference> {
    /** An endpoint of the configured API. */
    readonly endpoint: TApiReference extends TApi ? string : TEndpointOf<TApi>;
    /** Only a page with an `endpoint` can choose how it is filtered. */
    readonly filter: 'endpoint' extends keyof TConfig ? TFilterMode : never;
}

/**
 * The options of a page configuration that are checked by more than their own type.
 *
 * @typeParam TConfig - The page configuration.
 * @typeParam TApi - The API that it names.
 * @public
 */
export interface IPageConfigChecks<TConfig extends IPageConfig, TApi extends TApiReference>
    extends IPageEndpointCheck<TConfig, TApi> {
    /** Checked on its own, so that it is inferred separately from the other options. */
    readonly sections: unknown;
}

/**
 * The argument of {@link definePage}: the page's options and its sections.
 *
 * @remarks
 * The sections are inferred apart from the other options. That is what lets every `(root) => …` be
 * written without a type, however deeply it is nested. An unknown option is rejected by name.
 *
 * @typeParam TConfig - The page's options, being inferred.
 * @typeParam TSections - The page's sections, being inferred.
 * @typeParam TApi - The API that it names, which its `endpoint` is checked against.
 * @public
 */
export type TPageConfigArgument<
    TConfig extends IPageConfig,
    TSections extends TPageSections,
    TApi extends TApiReference = TPageConfigApi<TConfig>,
> = TInferableConfig<TConfig, IPageConfig, object, TConfig, IPageConfigChecks<TConfig, TApi>> & {
    /** The API that `endpoint` belongs to, which `TApi` is inferred from. */
    readonly api?: TApi;
    /**
     * What is on the page, grouped by area, such as `header`, `form` or `basket`. Each section
     * becomes a property of the page.
     */
    readonly sections?: TFreeNames<TSections, TPageName>;
};

/**
 * The page options of a defined page: the configuration's `api`, with its `endpoint` and `filter`, when it names one (which wins),
 * otherwise the options passed to the constructor.
 *
 * @remarks
 * A configuration whose `api` might be present, such as one widened to {@link IPageConfig}, gives
 * the base options instead: the configured API would win at runtime, so typing `api` from the
 * constructor's `apiUrl` would be unsound. Its `api` stays untyped; give the configuration a
 * definite `api`, or none, to type it.
 *
 * @typeParam TConfig - The page configuration.
 * @typeParam TOptions - The options type given to the constructor.
 * @public
 */
export type TDefinedPageOptions<
    TConfig,
    TOptions extends IBasePageOptions = IBasePageOptions,
> = TConfig extends {
    /** The API that the configuration names. */
    readonly api: infer TApi extends TApiReference;
}
    ? Pick<TConfig, Extract<keyof TConfig, 'endpoint' | 'filter'>> & {
          /** The API that the configuration names. */
          readonly api: TApi;
      }
    : 'api' extends keyof TConfig
      ? IBasePageOptions
      : TOptions;

/**
 * What {@link definePage} adds to a {@link BasePage} besides its sections.
 *
 * @typeParam TConfig - The page's options.
 * @typeParam TOptions - The options type given to the constructor.
 * @public
 */
export interface IConfiguredPage<TConfig extends IPageConfig, TOptions extends IBasePageOptions>
    extends BasePage<TDefinedPageOptions<TConfig, TOptions>>,
        IDefinedPageMark {
    /** The configured path; a subclass may still override it. */
    readonly path: string;
    /** The typed API client, available only when the configuration or the options name an API. */
    readonly api: TPageApi<TDefinedPageOptions<TConfig, TOptions>>;
}

/**
 * Whether {@link definePage} made a page object, or the class that it extends.
 *
 * @typeParam TPage - The page object.
 * @public
 */
export type TIsDefinedPage<TPage> = keyof IDefinedPageMark extends keyof TPage ? true : false;

/**
 * A page object built by {@link definePage}: a {@link BasePage} with each configured section as a
 * property.
 *
 * @typeParam TConfig - The page's options.
 * @typeParam TSections - The page's sections.
 * @typeParam TOptions - The options type given to the constructor.
 * @public
 */
export type TDefinedPage<
    TConfig extends IPageConfig,
    TSections extends TPageSections,
    TOptions extends IBasePageOptions = IBasePageOptions,
> = IConfiguredPage<TConfig, TOptions> & TPageSectionInstances<TSections>;

/**
 * The base class that {@link definePage} returns. Extend it to add the page's own actions and
 * checks.
 *
 * @remarks
 * The constructor is generic in its options, so they reach the instance type: constructing with
 * an `apiUrl` gives a typed `api`. An `api` in the configuration takes precedence over one
 * passed here.
 *
 * Limit: a plain `class X extends definePage(...)` lets TypeScript infer the default options, so
 * constructing it with an `apiUrl` accepts the options but its `api` stays untyped. To type
 * it, pass the options as a type argument to the base class, as `Typed` does in the example (the
 * options are then required).
 *
 * @example
 * ```ts
 * const Screen = definePage({ path: '/' });
 * const screen = new Screen(page, { apiUrl: 'https://api.example.test' });
 * const client: ApiClient = screen.api;
 *
 * class Typed extends definePage({ path: '/' })<{ apiUrl: string }> {}
 * await web.open(Typed, { apiUrl: 'https://api.example.test' });
 * ```
 *
 * @typeParam TConfig - The page's options.
 * @typeParam TSections - The page's sections.
 * @public
 */
export type TDefinedPageClass<TConfig extends IPageConfig, TSections extends TPageSections> = new <
    TOptions extends IBasePageOptions = IBasePageOptions,
>(
    page: Page,
    ...args: TBasePageArgs<TOptions>
) => TDefinedPage<TConfig, TSections, TOptions>;
