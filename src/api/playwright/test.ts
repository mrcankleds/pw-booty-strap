// `createApiTest`: the generated registry's `test`, with a typed `api` fixture.

import type { APIRequestContext, TestType } from '@playwright/test';
import { defineIdentities } from '../../auth/define.ts';
import {
    LOGIN_FIXTURE_TIMEOUT,
    withIdentities,
    type ISavedLoginFixture,
} from '../../auth/runtime/fixtures.ts';
import { identitySides } from '../../auth/runtime/identity-sides.ts';
import type {
    IIdentities,
    IIdentity,
    IIdentityChoice,
    IIdentityHandle,
    IIdentityManager,
    IIdentityTestFixtures,
    IIdentityWorkerFixtures,
    TIdentityMap,
    TIdentityName,
} from '../../auth/types.ts';
import { expect, test as base, type WebFixture } from '../../pom/fixtures/index.ts';
import {
    createApiClient,
    hasTokenFor,
    type IInternalClientOptions,
    type TRequestSource,
} from '../client/index.ts';
import {
    CLEAN_UP_TIMEOUT,
    cleanUpFixture,
    markTest,
    observerOf,
    runSession,
    trackPages,
    type ICleanUpSession,
} from './clean-up/index.ts';
import {
    registerApis,
    withBaseUrls,
    type TApiDefinitions,
    type TBaseUrlOverrides,
} from './page-registry.ts';
import { disposeAll, newApiContext, savedLoginIfNeeded } from './request-context.ts';
import { withTimeOfItsOwn } from './sign-in-time.ts';
import type { ICleanUp, TApiClientOf, TCleanUpSetting } from '../types/index.ts';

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

/**
 * The fixtures and options that {@link createApiTest} adds.
 *
 * @typeParam TRegistry - The generated registry.
 *
 * @public
 */
export interface IApiFixtures<TRegistry extends TApiDefinitions> {
    /** Typed clients for every generated API, sending requests through Playwright. */
    readonly api: TApiFixture<TRegistry>;
    /**
     * Replaces an API's generated base URL, by slug. Set it with `test.use()` or in the config.
     * Unset (`undefined`) keeps every generated base URL. The `undefined` default exists because
     * Playwright cannot type a `{}` default for a fixture whose type depends on `TRegistry`.
     */
    readonly apiBaseUrls: TBaseUrlOverrides<TRegistry> | undefined;
    /** Creates page objects; their typed `api` calls as the test's API identity. */
    readonly web: WebFixture;
    /** Has something deleted after the test that clean-up cannot see for itself. */
    readonly cleanUp: ICleanUp<TRegistry>;
}

/**
 * The `apiAs` fixture, added next to the identity fixtures.
 *
 * @typeParam TRegistry - The generated registry.
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IApiIdentityFixtures<
    TRegistry extends TApiDefinitions,
    TIdentities extends TIdentityMap,
> {
    /**
     * Typed clients that call as another identity, for tests that involve several users. Clients
     * are created once per identity and test. They send the identity's token for the API. Without one,
     * they send its saved login, and somebody who has not signed in yet does so with the first request.
     */
    readonly apiAs: (name: TIdentityName<TIdentities>) => TApiFixture<TRegistry>;
}

/**
 * Options for {@link createApiTest}.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IApiTestOptions<TIdentities extends TIdentityMap> {
    /** Who tests can run as, from `defineIdentities`. Adds `identity`, `auth` and `apiAs`. */
    readonly identities?: IIdentities<TIdentities>;
    /**
     * Whether a `401` is retried once with renewed credentials, by `api`, `apiAs` and the typed
     * clients of pages.
     *
     * @defaultValue `true`.
     */
    readonly retryOnUnauthorized?: boolean;
    /**
     * Whether an `ApiError`'s message shows the response body, for the same clients. Bodies can hold
     * secrets, so turn it on only where messages and reports may hold them.
     *
     * @defaultValue Each API's own `includeErrorBody`, from `playwright.config.ts`.
     */
    readonly includeErrorBody?: boolean;
    /**
     * Whether what tests create is deleted after each test, and as whom. See the `cleanUp` setting
     * of `defineConfig`.
     *
     * @defaultValue `false`.
     */
    readonly cleanUp?: TCleanUpSetting;
}

/**
 * The identity map of a test that declares no identities: it has no names, so `test.use({ identity })`
 * accepts no name on either side.
 *
 * @public
 */
export type TNoIdentities = Readonly<Record<0, IIdentity>>;

/** The worker-scoped fixtures that this package keeps to itself. */
interface IApiWorkerFixture {
    /** What clean-up needs until the worker ends. */
    readonly _cleanUpWorker: {
        /** Gives tokens. */
        readonly identities: IIdentityManager;
        /** What to do when the worker ends: delete what `beforeAll` hooks created. */
        readonly atEnd: (() => Promise<void>)[];
        /** The request contexts that those jobs use. */
        readonly hookContexts: Map<string, Promise<APIRequestContext>>;
    };
}

/** A fixture that this package keeps to itself, like {@link ISavedLoginFixture}. */
interface IApiRequestFixture {
    /** Remembers that a test is running, and not a `beforeAll` hook, which has no automatic fixtures. */
    readonly _marksTest: boolean;
    /** Records what the test creates and deletes it afterwards, or `undefined` when that is off. */
    readonly _cleanUpSession: ICleanUpSession | undefined;
    /**
     * Creates a request context that shares no cookies with the browser or with another identity.
     * It is disposed of after the test.
     */
    readonly _newApiRequest: (savedLogin?: string) => Promise<APIRequestContext>;
    /**
     * What API calls are sent through when they run as someone other than the browser's user, or
     * `undefined` when both are the same.
     */
    readonly _apiRequest: APIRequestContext | undefined;
}

/** The test-scoped and worker-scoped fixtures of the `test` of `pw-booty-strap/pom`. */
type TPomArgs =
    typeof base extends TestType<infer TTest, infer TWorker> ? readonly [TTest, TWorker] : never;

/**
 * What {@link createApiTest} returns.
 *
 * @typeParam TRegistry - The generated registry.
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface ICreatedApiTest<
    TRegistry extends TApiDefinitions,
    TIdentities extends TIdentityMap = TIdentityMap,
> {
    /**
     * The `test` of `pw-booty-strap/pom`, extended with the `api` and `apiAs` fixtures and
     * the identity fixtures.
     */
    readonly test: TestType<
        TPomArgs[0] &
            IIdentityTestFixtures<TIdentities> &
            IApiFixtures<TRegistry> &
            IApiIdentityFixtures<TRegistry, TIdentities>,
        TPomArgs[1] & IIdentityWorkerFixtures<TIdentities>
    >;
    /** Playwright's `expect`, re-exported so one import serves both. */
    readonly expect: typeof expect;
}

/**
 * Extends the `test` of `pw-booty-strap/pom` with an `api` fixture, and gives typed pages
 * the same APIs, identity and retry policy.
 *
 * @remarks
 * Every page in the test's browser context can use `{ api: "<slug>" }`, whether or not the `web`
 * fixture created it. Pages of a context that the test opened itself cannot, and their clients
 * have no identity.
 *
 * API calls run as `identity.api`. When that is not the browser's user, `identity.ui`, they have
 * cookies of their own, so that neither user acts with the other's session.
 *
 * The generated `tests/api/index.ts` calls this for you and re-exports `test` and `expect`.
 *
 * @example
 * ```ts
 * import { test, expect } from './api/index.ts';
 *
 * test('creates a user', async ({ api }) => {
 *     const { data } = await api.users.createUser({ body: { name: 'Ada' } });
 *     expect(data.name).toBe('Ada');
 * });
 * ```
 *
 * @typeParam TRegistry - The generated registry.
 * @param registry - Every generated API by slug.
 * @param options - The identities, the `401` retry switch and the error body switch.
 * @returns The extended `test`, and `expect`.
 *
 * @public
 */
export function createApiTest<
    const TRegistry extends TApiDefinitions,
    const TIdentities extends TIdentityMap = TNoIdentities,
>(
    registry: TRegistry,
    options: IApiTestOptions<TIdentities> = {},
): ICreatedApiTest<TRegistry, TIdentities> {
    // The fixtures are written against the unrefined identity map, where names are plain strings,
    // and the precise `test` type is restored once, below.
    const given = options.identities ?? defineIdentities({});
    const declared: IIdentities = { identities: given.identities, options: { ...given.options } };
    /**
     * Finds who a test's API calls run as.
     *
     * @param identity - The test's `identity` option.
     * @param manager - The worker's identities.
     * @returns The identity's handle, or `undefined` for nobody.
     */
    const apiHandle = (
        identity: IIdentityChoice,
        manager: IIdentityManager,
    ): IIdentityHandle | undefined => {
        const { api } = identitySides(identity, declared.options);
        return api === undefined ? undefined : manager.handle(api);
    };
    /**
     * Whether an identity can sign in to a site, so that its cookies can take the place of a token.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @returns `true` when it has a `storageState`.
     */
    const hasSavedLogin = (name: string): boolean =>
        declared.identities[name]?.storageState !== undefined;
    /**
     * Builds the options of every client in a test, so that `api`, `apiAs` and pages agree.
     *
     * @param identity - Who the clients call as, or `undefined`.
     * @param session - Records what the clients create, when clean-up is on.
     * @returns The client options.
     */
    const clientOptions = (
        identity: IIdentityHandle | undefined,
        session: ICleanUpSession | undefined,
    ): IInternalClientOptions => ({
        credentialContext: { identity, forceRefresh: false },
        retryOnUnauthorized: options.retryOnUnauthorized,
        includeErrorBody: options.includeErrorBody,
        hasSavedLogin: hasSavedLogin(identity?.name ?? ''),
        observer: observerOf(session, identity?.name ?? ''),
    });
    /**
     * Creates one client per registered API.
     *
     * @param requestFor - Finds what the requests to an API are sent through, by its slug.
     * @param overrides - The `apiBaseUrls` option.
     * @param identity - Who the clients call as, or `undefined`.
     * @param session - Records what the clients create, when clean-up is on.
     * @returns The typed clients.
     */
    const clientsFor = (
        requestFor: (slug: string) => TRequestSource,
        overrides: TBaseUrlOverrides<TRegistry> | undefined,
        identity: IIdentityHandle | undefined,
        session: ICleanUpSession | undefined,
    ): TApiFixture<TRegistry> => {
        const api = Object.fromEntries(
            Object.entries(withBaseUrls(registry, overrides)).map(([slug, definition]) => [
                slug,
                createApiClient(definition, requestFor(slug), clientOptions(identity, session)),
            ]),
        );
        // `Object.fromEntries` widens the keys to `string`. Every slug of the registry gets
        // exactly one client built from its own definition, so this restores `TApiFixture`.
        return api as TApiFixture<TRegistry>;
    };
    const test = withIdentities(base, declared).extend<
        IApiFixtures<TRegistry> &
            IApiIdentityFixtures<TRegistry, TIdentityMap> &
            IApiRequestFixture &
            ISavedLoginFixture,
        IApiWorkerFixture
    >({
        apiBaseUrls: [undefined, { option: true }],
        _newApiRequest: [
            async ({ playwright }, use) => {
                const contexts: APIRequestContext[] = [];
                try {
                    await use(async (savedLogin) => {
                        const context = await newApiContext(playwright, savedLogin);
                        contexts.push(context);
                        return context;
                    });
                } finally {
                    await Promise.all(contexts.map(async (context) => context.dispose()));
                }
            },
            { box: true },
        ],
        _apiRequest: [
            async (
                { identity, identities, _newApiRequest: newApiRequest, _savedLogin: savedLogin },
                use,
                testInfo,
            ) => {
                const { api, ui } = identitySides(identity, declared.options);
                if (api === ui) {
                    await use(undefined);
                    return;
                }
                // In a fixture that has a timeout of its own, this changes that one.
                testInfo.setTimeout(testInfo.timeout);
                const need = { slugs: Object.keys(registry), identities, savedLogin };
                await use(await newApiRequest(await savedLoginIfNeeded(need, api)));
            },
            { scope: 'test', timeout: LOGIN_FIXTURE_TIMEOUT, box: true },
        ],
        _cleanUpWorker: [
            async ({ identities }, use) => {
                const atEnd: (() => Promise<void>)[] = [];
                const hookContexts = new Map<string, Promise<APIRequestContext>>();
                await use({ identities, atEnd, hookContexts });
                try {
                    for (const job of atEnd.reverse()) {
                        await job();
                    }
                } finally {
                    await disposeAll(hookContexts.values());
                }
            },
            { scope: 'worker', timeout: CLEAN_UP_TIMEOUT, box: true },
        ],
        _marksTest: [
            // eslint-disable-next-line no-empty-pattern -- Playwright needs a destructured argument
            async ({}, use, testInfo) => {
                markTest(testInfo);
                await use(true);
            },
            { auto: options.cleanUp !== undefined && options.cleanUp !== false, box: true },
        ],
        _cleanUpSession: [
            async (
                {
                    _cleanUpWorker: { identities, atEnd, hookContexts },
                    playwright,
                    request,
                    _apiRequest: apiRequest,
                    _savedLogin: savedLogin,
                    apiBaseUrls,
                    identity,
                    actionTimeout,
                    baseURL,
                    clientCertificates,
                    contextOptions,
                    extraHTTPHeaders,
                    httpCredentials,
                    ignoreHTTPSErrors,
                    proxy,
                    userAgent,
                },
                use,
                testInfo,
            ) => {
                if (options.cleanUp === undefined || options.cleanUp === false) {
                    await use(undefined);
                    return;
                }
                await runSession(
                    {
                        setting: options.cleanUp,
                        definitions: withBaseUrls(registry, apiBaseUrls),
                        slugs: Object.keys(registry),
                        identities,
                        savedLogin,
                        fallback: declared.options.defaultApiIdentity,
                        hasSavedLogin,
                        own: apiHandle(identity, identities)?.name ?? '',
                        ownRequest: apiRequest ?? request,
                        playwright,
                        atEnd,
                        hookContexts,
                        requestSettings: {
                            actionTimeout,
                            baseURL,
                            clientCertificates,
                            contextOptions,
                            extraHTTPHeaders,
                            httpCredentials,
                            ignoreHTTPSErrors,
                            proxy,
                            userAgent,
                        },
                        testInfo,
                    },
                    use,
                );
            },
            { scope: 'test', timeout: CLEAN_UP_TIMEOUT, box: true },
        ],
        cleanUp: async ({ _cleanUpSession: session, identity }, use, testInfo) => {
            const { api: current } = identitySides(identity, declared.options);
            await use(cleanUpFixture<TRegistry>(session, current ?? '', testInfo));
        },
        api: async (
            {
                _cleanUpSession: session,
                request,
                _apiRequest: apiRequest,
                apiBaseUrls,
                identity,
                identities,
            },
            use,
        ) => {
            await use(
                clientsFor(
                    () => apiRequest ?? request,
                    apiBaseUrls,
                    apiHandle(identity, identities),
                    session,
                ),
            );
        },
        apiAs: async (
            {
                _cleanUpSession: session,
                request,
                _apiRequest: apiRequest,
                _newApiRequest: newApiRequest,
                _savedLogin: savedLogin,
                apiBaseUrls,
                identity,
                identities,
            },
            use,
            testInfo,
        ) => {
            // Every other identity gets its own request contexts, so that cookies set by one identity's
            // responses are never sent on another identity's requests. They are opened when the first
            // request is sent, so that nobody signs in for a test that does not need it.
            const { api } = identitySides(identity, declared.options);
            const contexts = new Map<string, Promise<APIRequestContext>>();
            const contextOf = async (
                name: string,
                usesLogin: boolean,
            ): Promise<APIRequestContext> => {
                const key = `${String(usesLogin)} ${name}`;
                const opened =
                    contexts.get(key) ??
                    (usesLogin
                        ? withTimeOfItsOwn(testInfo, async () =>
                              newApiRequest(await savedLogin(name)),
                          )
                        : newApiRequest());
                contexts.set(key, opened);
                return opened;
            };
            const cache = new Map<string, TApiFixture<TRegistry>>();
            await use((name) => {
                const known = cache.get(name);
                if (known !== undefined) {
                    return known;
                }
                const handle = identities.handle(name);
                const created = clientsFor(
                    name === api
                        ? () => apiRequest ?? request
                        : (slug) => async () => contextOf(name, !hasTokenFor(handle, slug)),
                    apiBaseUrls,
                    handle,
                    session,
                );
                cache.set(name, created);
                return created;
            });
        },
        // On `context` rather than `web`, so that pages created without `web` cannot miss out.
        // The session comes first, so that it ends after the browser context has closed.
        context: async (
            {
                _cleanUpSession: session,
                context,
                _apiRequest: apiRequest,
                apiBaseUrls,
                identity,
                identities,
            },
            use,
        ) => {
            const handle = apiHandle(identity, identities);
            const settle =
                session === undefined
                    ? undefined
                    : await trackPages(context, session.tracker, handle?.name ?? '');
            const unregister = registerApis(context, {
                registry,
                resolved: withBaseUrls(registry, apiBaseUrls),
                options: clientOptions(handle, session),
                request: apiRequest,
            });
            await use(context);
            await settle?.();
            unregister();
        },
    });
    return { test, expect };
}
