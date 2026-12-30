// `withIdentities`: adds identities to any Playwright `test`.

import { dirname, resolve } from 'node:path';
import type {
    Browser,
    BrowserContextOptions,
    Fixtures,
    PlaywrightTestArgs,
    PlaywrightTestOptions,
    PlaywrightWorkerArgs,
    PlaywrightWorkerOptions,
    TestType,
} from '@playwright/test';
import { LOGGER } from '../../log/index.ts';
import { definedOnly } from '../../lib/values/index.ts';
import { RESTORE_SESSION } from '../../lib/session-storage.ts';
import { identitySides } from './identity-sides.ts';
import { IdentityManager } from './IdentityManager.ts';
import type {
    IAuthFixture,
    IIdentities,
    IIdentityHandle,
    IIdentityManager,
    IIdentityTestFixtures,
    IIdentityWorkerFixtures,
    IStorageStateLoginOptions,
    TIdentityMap,
} from '../types.ts';

/**
 * What every Playwright `test` provides to test-scoped fixtures.
 *
 * @public
 */
export type TPlaywrightTestArgs = PlaywrightTestArgs & PlaywrightTestOptions;

/**
 * What every Playwright `test` provides to worker-scoped fixtures.
 *
 * @public
 */
export type TPlaywrightWorkerArgs = PlaywrightWorkerArgs & PlaywrightWorkerOptions;

/**
 * The `test` that {@link withIdentities} returns.
 *
 * @typeParam TTest - The test-scoped fixtures of the original `test`.
 * @typeParam TWorker - Its worker-scoped fixtures.
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export type TIdentityTest<
    TTest extends TPlaywrightTestArgs,
    TWorker extends TPlaywrightWorkerArgs,
    TIdentities extends TIdentityMap,
> = TestType<
    TTest & IIdentityTestFixtures<TIdentities>,
    TWorker & IIdentityWorkerFixtures<TIdentities>
>;

/**
 * A fixture that this package keeps to itself: it is missing from the public types, and its
 * underscore keeps it apart from the fixtures of users.
 */
export interface ISavedLoginFixture {
    /**
     * Returns the file with an identity's saved login, signing in first when needed.
     *
     * @param name - The identity name.
     * @returns The file path, or `undefined` when the identity has no `storageState`.
     */
    readonly _savedLogin: (name: string) => Promise<string | undefined>;
}

/** The worker fixture with the browser for logins. Playwright's own would start for every test. */
interface ILoginBrowserFixture {
    /** Starts the browser when it is first called. */
    readonly _loginBrowser: () => Promise<Browser>;
}

/**
 * Builds the `auth` fixture: the handle of the API identity, plus `as()` for the others.
 *
 * @param manager - The worker's manager.
 * @param identity - The test's API identity, or `undefined` when it has none.
 * @returns The fixture value.
 */
function authFixture(manager: IIdentityManager, identity: string | undefined): IAuthFixture {
    /**
     * Rejects, because the test has no API identity.
     *
     * @returns A rejected promise whose message says how to choose an identity.
     */
    const none = async (): Promise<never> =>
        Promise.reject(
            new Error(
                'This test has no API identity. Choose one with ' +
                    '`test.use({ identity: { api: "<name>" } })`, set `defaultApiIdentity` in ' +
                    '`defineIdentities`, or use `auth.as("<name>")`.',
            ),
        );
    const current: IIdentityHandle | undefined =
        identity === undefined ? undefined : manager.handle(identity);
    return {
        name: identity ?? '',
        token: async (credential, options) => current?.token(credential, options) ?? none(),
        header: async (credential, options) => current?.header(credential, options) ?? none(),
        invalidate: async (credential) => current?.invalidate(credential) ?? none(),
        hasToken: (credential) => current?.hasToken(credential) ?? false,
        as: (name) => manager.handle(name),
    };
}

/**
 * How long, in milliseconds, a fixture that signs in may take before it sets the test's own timeout
 * instead. Having a value is what gives the fixture a time of its own, so that a login
 * always knows how long it has, however long the browser took to start.
 */
export const LOGIN_FIXTURE_TIMEOUT = 30_000;

/** The client certificates of a project, as its `clientCertificates` option holds them. */
type TClientCertificates = NonNullable<BrowserContextOptions['clientCertificates']>;

/**
 * Resolves the files of client certificates against the folder of the Playwright config, as
 * Playwright does for its own `context` fixture.
 *
 * @param certificates - The project's certificates.
 * @param configFile - The path of the Playwright config, if there is one.
 * @returns The certificates with absolute paths, or `undefined` when there are none.
 */
function resolveCertificates(
    certificates: TClientCertificates | undefined,
    configFile: string | undefined,
): TClientCertificates | undefined {
    if (certificates === undefined || certificates.length === 0) {
        return undefined;
    }
    const folder = configFile === undefined ? process.cwd() : dirname(configFile);
    /**
     * Resolves one file.
     *
     * @param path - The path, if the certificate has that file.
     * @returns The absolute path, or `undefined`.
     */
    const absolute = (path: string | undefined): string | undefined =>
        path === undefined ? undefined : resolve(folder, path);
    return certificates.map(({ certPath, keyPath, pfxPath, ...certificate }) => ({
        ...certificate,
        ...definedOnly({
            certPath: absolute(certPath),
            keyPath: absolute(keyPath),
            pfxPath: absolute(pfxPath),
        }),
    }));
}

/**
 * Extends a Playwright `test` with identities: an `identity` option, an `identities` worker
 * fixture, an `auth` fixture for `identity.api`, and a `storageState` that belongs to `identity.ui`.
 *
 * @remarks
 * The `storageState` fixture is replaced only when `identity.ui` declares a `storageState`
 * provider; otherwise the project's `use.storageState` applies as usual.
 *
 * A login uses the project's browser settings, such as `proxy` and `locale`, in a browser of its
 * own. That browser starts only when there is no saved login to reuse, so tests that only call an
 * API need none. Setting up
 * `storageState` has as much time as one test, and does not use up the time of the test itself.
 *
 * @example
 * ```ts
 * import { test as base } from '@playwright/test';
 * import { withIdentities } from 'pw-booty-strap/auth';
 *
 * export const test = withIdentities(base, IDENTITIES);
 * test.use({ identity: { api: 'admin', ui: 'viewer' } });
 * ```
 *
 * @typeParam TTest - The test-scoped fixtures of the original `test`.
 * @typeParam TWorker - Its worker-scoped fixtures.
 * @typeParam TIdentities - The identity map.
 * @param test - The `test` to extend.
 * @param identities - What `defineIdentities` returned.
 * @returns The extended `test`.
 *
 * @public
 */
export function withIdentities<
    TTest extends TPlaywrightTestArgs,
    TWorker extends TPlaywrightWorkerArgs,
    const TIdentities extends TIdentityMap,
>(
    test: TestType<TTest, TWorker>,
    identities: IIdentities<TIdentities>,
): TIdentityTest<TTest, TWorker, TIdentities> {
    // The fixtures are written once against the unrefined identity map, where names are plain
    // strings, because Playwright's `Fixtures` type cannot be solved for a generic `test`.
    const erased: IIdentities = {
        identities: identities.identities,
        options: { ...identities.options },
    };
    const fixtures: Fixtures<
        IIdentityTestFixtures & ISavedLoginFixture,
        IIdentityWorkerFixtures & ILoginBrowserFixture,
        TPlaywrightTestArgs,
        TPlaywrightWorkerArgs
    > = {
        identity: [{}, { option: true }],
        identities: [
            // Playwright needs a destructured first argument to see the dependencies; the
            // browser name only labels this worker's log messages.
            async ({ browserName }, use) => {
                await use(
                    new IdentityManager(erased, { log: LOGGER.child(`auth:${browserName}`) }),
                );
            },
            { scope: 'worker' },
        ],
        _loginBrowser: [
            async ({ playwright, browserName, connectOptions }, use) => {
                let opened: Promise<Browser> | undefined;
                await use(async () => {
                    const type = playwright[browserName];
                    opened ??=
                        connectOptions === undefined
                            ? type.launch()
                            : type.connect(connectOptions.wsEndpoint, connectOptions);
                    return opened;
                });
                // One that did not start has been reported by the login that needed it.
                await opened?.then(async (browser) => browser.close()).catch(() => undefined);
            },
            { scope: 'worker', box: true },
        ],
        auth: async ({ identity, identities: manager }, use) => {
            await use(authFixture(manager, identitySides(identity, erased.options).api));
        },
        _savedLogin: [
            async (
                {
                    identities: manager,
                    _loginBrowser: openBrowser,
                    baseURL,
                    actionTimeout,
                    navigationTimeout,
                    contextOptions,
                    bypassCSP,
                    clientCertificates,
                    colorScheme,
                    deviceScaleFactor,
                    extraHTTPHeaders,
                    geolocation,
                    hasTouch,
                    httpCredentials,
                    ignoreHTTPSErrors,
                    isMobile,
                    locale,
                    permissions,
                    proxy,
                    serviceWorkers,
                    timezoneId,
                    userAgent,
                    viewport,
                },
                use,
                testInfo,
            ) => {
                // An older Playwright refuses to run with a fixture that asks for these options.
                const { contrast, forcedColors, locateOnlyVisible, reducedMotion, screen } =
                    testInfo.project.use;
                const options: IStorageStateLoginOptions = {
                    timeout: testInfo.timeout,
                    actionTimeout,
                    navigationTimeout,
                    // What Playwright gives its own `context` fixture, without the settings that a
                    // login ignores.
                    contextOptions: {
                        ...contextOptions,
                        ...definedOnly({
                            bypassCSP,
                            clientCertificates: resolveCertificates(
                                clientCertificates,
                                testInfo.config.configFile,
                            ),
                            colorScheme,
                            contrast,
                            deviceScaleFactor,
                            extraHTTPHeaders,
                            forcedColors,
                            geolocation,
                            hasTouch,
                            httpCredentials,
                            ignoreHTTPSErrors,
                            isMobile,
                            locale,
                            locateOnlyVisible,
                            permissions,
                            proxy,
                            reducedMotion,
                            screen,
                            serviceWorkers,
                            timezoneId,
                            userAgent,
                            viewport,
                        }),
                    },
                };
                await use(async (name) =>
                    manager.storageStateFor(name, openBrowser, baseURL, options),
                );
            },
            { box: true },
        ],
        storageState: [
            async ({ identity, storageState, _savedLogin: savedLogin }, use, testInfo) => {
                const { ui } = identitySides(identity, erased.options);
                if (ui === undefined) {
                    await use(storageState);
                    return;
                }
                // In a fixture that has a timeout of its own, this changes that one.
                testInfo.setTimeout(testInfo.timeout);
                await use((await savedLogin(ui)) ?? storageState);
            },
            { scope: 'test', timeout: LOGIN_FIXTURE_TIMEOUT },
        ],
        context: [
            async ({ context, identity }, use) => {
                const { ui } = identitySides(identity, erased.options);
                if (
                    ui !== undefined &&
                    erased.identities[ui]?.storageState?.sessionStorage === true
                ) {
                    await context.addInitScript(RESTORE_SESSION);
                }
                await use(context);
            },
            { scope: 'test', box: true },
        ],
    };
    const plain: TestType<TPlaywrightTestArgs, TPlaywrightWorkerArgs> = test;
    const extended = plain.extend<
        IIdentityTestFixtures & ISavedLoginFixture,
        IIdentityWorkerFixtures & ILoginBrowserFixture
    >(fixtures);
    // The one cast: `fixtures` is the same object seen through the erased identity map, and the
    // fixture names and value shapes are identical, so this only restores the precise names.
    return extended as unknown as TIdentityTest<TTest, TWorker, TIdentities>;
}
