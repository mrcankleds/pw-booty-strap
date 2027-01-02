// Remembers, for each test's browser context, the generated APIs and how to call them. The test
// of `createApiTest` registers them, so a page resolves `{ api: "users" }` without importing the
// registry, and its client sends what the `api` fixture would.

import type { APIRequestContext, BrowserContext, Page } from '@playwright/test';
import type { IApiClientOptions } from '../client/index.ts';
import type { IApiDefinition, TApiClientOf } from '../types/index.ts';

/** Generated APIs by slug, as the generated registry exports them. */
export type TApiDefinitions = Readonly<Record<string, IApiDefinition>>;

/**
 * The `api` fixture: one typed client per registered slug.
 *
 * @typeParam TRegistry - The generated registry.
 *
 * @public
 */
export type TApiFixture<TRegistry extends TApiDefinitions> = {
    readonly [TSlug in keyof TRegistry]: TApiClientOf<TRegistry[TSlug]>;
};

/** What a test registers for the pages of its browser context. */
interface IPageApis {
    /** The APIs as they were passed to `createApiTest`. */
    readonly registry: TApiDefinitions;
    /** The same APIs, with the test's base URL overrides applied. */
    readonly resolved: TApiDefinitions;
    /** How the test's clients call those APIs. */
    readonly options: IApiClientOptions;
    /**
     * What to send through when API calls run as someone other than the browser's user, so that
     * neither gets the other's cookies. `undefined` means each page's own `page.request`.
     */
    readonly request: APIRequestContext | undefined;
}

/** An API that is ready to be called from a page. */
interface IPageApi {
    /** The definition, with any base URL override applied. */
    readonly definition: IApiDefinition;
    /** The options to create its client with. */
    readonly options: IApiClientOptions;
    /** What its client sends requests through. */
    readonly request: APIRequestContext;
}

/** What is registered for each browser context. */
const REGISTERED = new WeakMap<BrowserContext, IPageApis>();

/** The base URL overrides of a registry: optional, by known slug only. */
export type TBaseUrlOverrides<TRegistry extends TApiDefinitions> = Readonly<
    Partial<Record<Extract<keyof TRegistry, string>, string>>
>;

/**
 * Applies per-slug base URL overrides to a registry.
 *
 * @typeParam TRegistry - The generated APIs.
 * @param registry - The generated APIs.
 * @param baseUrls - Replacement base URLs by slug; slugs without one keep their own, and
 * `undefined` keeps them all.
 * @returns The registry, with the overrides applied.
 * @throws An `Error` naming the slug when an override is not an absolute HTTP(S) URL, or the key
 * when it is not a slug of the registry.
 *
 * @internal
 */
export function withBaseUrls<TRegistry extends TApiDefinitions>(
    registry: TRegistry,
    baseUrls: TBaseUrlOverrides<TRegistry> | undefined,
): TApiDefinitions {
    const known = Object.keys(registry);
    const overrides: Readonly<Record<string, string | undefined>> = baseUrls ?? {};
    for (const [slug, baseUrl] of Object.entries(overrides)) {
        if (!known.includes(slug)) {
            throw new Error(
                `apiBaseUrls["${slug}"] is not a known API. Known slugs: ${known.map((name) => `"${name}"`).join(', ') || '(none)'}.`,
            );
        }
        if (baseUrl === undefined) {
            continue;
        }
        if (!URL.canParse(baseUrl)) {
            throw new Error(
                `apiBaseUrls["${slug}"] must be an absolute URL such as "http://localhost:3000", but is "${baseUrl}".`,
            );
        }
        const { protocol } = new URL(baseUrl);
        if (protocol !== 'http:' && protocol !== 'https:') {
            throw new Error(
                `apiBaseUrls["${slug}"] must be an http or https URL, but is "${baseUrl}".`,
            );
        }
    }
    return Object.fromEntries(
        Object.entries(registry).map(([slug, definition]) => [
            slug,
            { ...definition, baseUrl: overrides[slug] ?? definition.baseUrl },
        ]),
    );
}

/**
 * Makes a test's APIs available to every page of its browser context.
 *
 * @remarks
 * The key is the context rather than the page, so that popups and `context.newPage()` act as the
 * same identity, while another context, which is usually another user, does not.
 *
 * @param context - The test's browser context.
 * @param api - The registry, the same with overrides applied, and the test's client options.
 * @returns A function that forgets them, for when the test ends. A reused context would otherwise
 * lend one test's identity to the next.
 *
 * @internal
 */
export function registerApis(context: BrowserContext, api: IPageApis): () => void {
    REGISTERED.set(context, api);
    return () => {
        REGISTERED.delete(context);
    };
}

/**
 * Makes the APIs of one browser context available to the pages of another, for a second visitor in the
 * same test.
 *
 * @param from - The test's browser context.
 * @param to - The other one.
 * @returns A function that forgets them, for when the other context is closed.
 *
 * @internal
 */
export function shareApis(from: BrowserContext, to: BrowserContext): () => void {
    const api = REGISTERED.get(from);
    return api === undefined
        ? () => {
              // There is nothing to forget.
          }
        : registerApis(to, api);
}

/**
 * Resolves a slug or a definition to what a page needs to call or mock that API.
 *
 * @remarks
 * A definition counts as registered when it shares its `sdk` with one in the registry, which
 * stays true of a copy such as `{ ...USERS_API, baseUrl }`. A registered definition gets the
 * test's identity, and the base URL override unless it changed `baseUrl` itself. An unregistered
 * definition follows the test's retry and error body settings but never receives its identity,
 * whose token is meant for other servers; it sends through `page.request`.
 *
 * @param page - The page, whose browser context is searched.
 * @param api - A slug or a definition.
 * @returns The definition, the client options and what to send requests through.
 * @throws An `Error` that explains the fix when a slug is not registered for the page.
 *
 * @internal
 */
export function resolveApi(page: Page, api: string | IApiDefinition): IPageApi {
    const registered = REGISTERED.get(page.context());
    if (typeof api === 'string') {
        return resolveSlug(page, registered, api);
    }
    return registered === undefined
        ? { definition: api, options: {}, request: page.request }
        : resolveDefinition(page, registered, api);
}

/**
 * Resolves a slug against a context's registered APIs.
 *
 * @param page - The page.
 * @param registered - What the page's context registered, if anything.
 * @param slug - The API's slug.
 * @returns The definition, the client options and what to send requests through.
 * @throws An `Error` that explains the fix when the slug is not registered.
 */
function resolveSlug(page: Page, registered: IPageApis | undefined, slug: string): IPageApi {
    if (registered === undefined) {
        throw new Error(
            `The API "${slug}" is not known to this page. Use the generated \`test\` ` +
                "(tests/api/index.ts) and a page in that test's browser context so that slugs " +
                'resolve, or pass the definition itself, for example `{ api: USERS_API }`. If ' +
                'there is no generated `test` yet, add the API to `api` in playwright.config.ts ' +
                'and run `pw-booty-strap generate-api`.',
        );
    }
    const definition = registered.resolved[slug];
    if (definition === undefined) {
        const known = Object.keys(registered.resolved).map((name) => `"${name}"`);
        throw new Error(
            `The API "${slug}" is not known to this page. Known slugs: ${known.join(', ') || '(none)'}. ` +
                'Add it to `api` in playwright.config.ts and run `pw-booty-strap generate-api`.',
        );
    }
    return {
        definition,
        options: registered.options,
        request: registered.request ?? page.request,
    };
}

/**
 * Resolves a definition against a context's registered APIs.
 *
 * @param page - The page.
 * @param registered - What the page's context registered.
 * @param api - The definition.
 * @returns The definition, with the registry's base URL override where it applies, the client
 *   options and what to send requests through.
 */
function resolveDefinition(page: Page, registered: IPageApis, api: IApiDefinition): IPageApi {
    const matches = Object.entries(registered.registry).filter(
        ([, known]) => known.sdk === api.sdk,
    );
    if (matches.length === 0) {
        const { retryOnUnauthorized, includeErrorBody } = registered.options;
        return {
            definition: api,
            options: { retryOnUnauthorized, includeErrorBody },
            request: page.request,
        };
    }
    const slug = matches.find(([, known]) => known.baseUrl === api.baseUrl)?.[0];
    const baseUrl = slug === undefined ? undefined : registered.resolved[slug]?.baseUrl;
    return {
        definition: baseUrl === undefined ? api : { ...api, baseUrl },
        options: registered.options,
        request: registered.request ?? page.request,
    };
}
