// The public type surface of `pw-booty-strap/auth`. Nothing here imports hey-api or zod;
// Playwright is imported for types only. `src/api` may import from here, never the reverse.

import type { Browser, BrowserContextOptions, Page } from '@playwright/test';

/**
 * An access token and what is known about its lifetime.
 *
 * @public
 */
export interface IToken {
    /** The token value that is sent with requests. */
    readonly accessToken: string;
    /** The scheme that the token is sent with, such as `"Bearer"`. */
    readonly tokenType: string;
    /** When the token expires, in epoch milliseconds. Absent when the token does not expire. */
    readonly expiresAt?: number;
    /** A refresh token, when the issuer returned one. */
    readonly refreshToken?: string;
    /** An OpenID Connect ID token, when the issuer returned one. */
    readonly idToken?: string;
    /** The granted scopes, space-separated, when the issuer returned them. */
    readonly scope?: string;
}

/**
 * The token type and fallback lifetime shared by the providers that wrap or fetch a token, such as
 * `staticToken`, `loginRequest` and the `oauth2` grants.
 *
 * @public
 */
export interface ITokenLifetimeOptions {
    /**
     * The token type. Defaults to `Bearer`.
     *
     * @remarks
     * The `oauth2` grants do not take this option: they use the `token_type` the endpoint returns.
     */
    readonly tokenType?: string;
    /**
     * A fallback lifetime in milliseconds, for tokens that report no expiry of their own.
     *
     * @remarks
     * It is used only after every other source of expiry: an `expires_in` from the token endpoint,
     * then a cookie's `expires` in a storage state, then the JWT `exp`
     * claim (decoded, never verified). Without any of these the token never expires, except that of
     * `loginRequest`, which lasts an hour.
     */
    readonly maxAge?: number;
}

/**
 * The logger that token providers write to. It never receives secrets or token values.
 *
 * @public
 */
export interface IAuthLogger {
    /**
     * Writes diagnostic detail.
     *
     * @param message - The message, free of secrets.
     */
    debug: (message: string) => void;
    /**
     * Writes a warning, such as a token URL that is not HTTPS.
     *
     * @param message - The message, free of secrets.
     */
    warn: (message: string) => void;
}

/**
 * What a {@link ITokenProvider} is given when it acquires or refreshes a token.
 *
 * @public
 */
export interface ITokenProviderContext {
    /** The `fetch` to send token requests with. Playwright is not used, so secrets stay out of traces. */
    readonly fetch: typeof globalThis.fetch;
    /** Aborts the token request, for example when the test times out. */
    readonly signal?: AbortSignal;
    /** Where the provider reports progress and warnings. */
    readonly log: IAuthLogger;
    /** The clock in epoch milliseconds. Defaults to `Date.now` when absent. */
    readonly now?: () => number;
}

/**
 * Acquires, and optionally refreshes, one kind of token, such as an OAuth 2.0 client-credentials
 * grant.
 *
 * @public
 */
export interface ITokenProvider {
    /** A short name for the provider kind, such as `"oauth2.clientCredentials"`. */
    readonly kind: string;
    /**
     * Non-secret configuration and hashed secrets that identify this provider's tokens. When it
     * changes, for example after a secret is rotated, cached tokens are no longer reused.
     */
    readonly fingerprint: readonly unknown[];
    /** Whether tokens are cached on disk and shared between workers and runs. */
    readonly persist: boolean;
    /**
     * Acquires a new token.
     *
     * @param context - The `fetch`, abort signal and logger to use.
     * @returns The new token.
     */
    acquire: (context: ITokenProviderContext) => Promise<IToken>;
    /**
     * Exchanges a token for a new one, typically with its refresh token. When absent, or when it
     * rejects, a new token is acquired instead.
     *
     * @param token - The token to refresh.
     * @param context - The `fetch`, abort signal and logger to use.
     * @returns The new token.
     */
    refresh?: (token: IToken, context: ITokenProviderContext) => Promise<IToken>;
}

/**
 * A secret value, or a function that reads it lazily, such as `env("CLIENT_SECRET")`. It also suits
 * settings that are not secret but differ between environments.
 *
 * @remarks
 * A function that returns `undefined` means that the secret is missing.
 *
 * @public
 */
export type TSecret = string | (() => string | undefined | Promise<string | undefined>);

/**
 * Options for {@link IIdentityHandle.token} and {@link IIdentityHandle.header}.
 *
 * @public
 */
export interface ITokenRequestOptions {
    /**
     * A value that the same method returned earlier and that a server refused with `401`. When
     * the cached token still produces it, the token is renewed; when another request, worker or
     * process has already renewed it, the newer value is returned without renewing again.
     */
    readonly rejected?: string | undefined;
}

/**
 * The arguments of a credential read ({@link IIdentityHandle.token} and
 * {@link IIdentityHandle.header}).
 *
 * @remarks
 * When `"default"` is among the declared names, or the names are widened to `string`, the
 * credential is optional. Otherwise the identity has no default credential, so the name is
 * required, and an explicit `undefined` is rejected too.
 *
 * @typeParam TCredentialName - The credential names that the identity declares.
 *
 * @public
 */
export type TCredentialReadArgs<TCredentialName extends string> = 'default' extends TCredentialName
    ? [credential?: TCredentialName, options?: ITokenRequestOptions]
    : [credential: TCredentialName, options?: ITokenRequestOptions];

/* eslint-disable @typescript-eslint/method-signature-style -- Method syntax keeps these parameters
   bivariant on purpose: runtime code holds any identity as `IIdentityHandle<string>`, and the
   manager validates credential names when they are used. */
/**
 * One credential of an identity, ready to send.
 *
 * @remarks
 * Credential names are `"default"` (the identity's `token`) and the keys of its `credentials`.
 *
 * @typeParam TCredentialName - The credential names that this identity declares.
 *
 * @public
 */
export interface IIdentityHandle<TCredentialName extends string = string> {
    /** The identity's name, such as `"admin"`. */
    readonly name: string;
    /**
     * Returns a fresh access token, acquiring or refreshing it when needed.
     *
     * @param args - The credential name, then a refused access token to renew. The name defaults
     * to `"default"`, and is required when the identity declares no default credential.
     * @returns The access token.
     * @throws An `Error` that names the identity, when it does not declare the credential or its
     * token cannot be had, for example because an environment variable is missing.
     */
    token(...args: TCredentialReadArgs<TCredentialName>): Promise<string>;
    /**
     * Returns an `Authorization` header value, such as `"Bearer eyJ…"`.
     *
     * @param args - The credential name, then a refused header value to renew. The name defaults
     * to `"default"`, and is required when the identity declares no default credential.
     * @returns The header value.
     * @throws An `Error` that names the identity, when it does not declare the credential or its
     * token cannot be had, for example because an environment variable is missing.
     */
    header(...args: TCredentialReadArgs<TCredentialName>): Promise<string>;
    /**
     * Discards the cached token, so the next call acquires a new one.
     *
     * @remarks
     * Await it. An acquisition that was already running is not cancelled, and its callers still
     * receive that token, but it is not cached and later calls do not use it.
     *
     * @param credential - The credential name. Defaults to `"default"`.
     */
    invalidate(credential?: TCredentialName): Promise<void>;
    /**
     * Whether the identity declares a token credential. Getting it with {@link IIdentityHandle.token}
     * can still fail, for example when an environment variable is missing.
     *
     * @param credential - The credential name. Defaults to `"default"`.
     * @returns `true` when the credential is declared.
     */
    hasToken(credential?: TCredentialName): boolean;
}
/* eslint-enable @typescript-eslint/method-signature-style */

/**
 * What a credential supplier of `pw-booty-strap/api` is called with.
 *
 * @public
 */
export interface ICredentialContext {
    /** The identity that the test's API calls run as, or `undefined` when it has none. */
    readonly identity: IIdentityHandle | undefined;
    /** `true` when a request was refused with `401` and the token should be renewed. */
    readonly forceRefresh: boolean;
}

/**
 * What a {@link IStorageStateProvider} is given to log in through the UI.
 *
 * @public
 */
export interface IStorageStateLoginContext {
    /** A page in a fresh browser context, whose storage state is saved afterwards. */
    readonly page: Page;
    /** The identity that is logging in. */
    readonly identity: IIdentityHandle;
    /** The project's `baseURL`, if it has one. */
    readonly baseURL: string | undefined;
}

/**
 * What a UI login is given by name, such as the user and password. Each value is a text, or a
 * function that reads it, such as `env('SHOPPER_EMAIL')`.
 *
 * @public
 */
export type TLoginInputs = Readonly<Record<string, TSecret>>;

/**
 * Produces a browser storage state (cookies and local storage) for an identity, typically by
 * logging in through the UI once and reusing the result.
 *
 * @public
 */
export interface IStorageStateProvider {
    /** How long a saved storage state is reused, in milliseconds. */
    readonly maxAge: number;
    /** The cookie that keeps the user signed in, if it has been named. */
    readonly sessionCookie?: string;
    /** Whether `sessionStorage` is saved and put back as well. */
    readonly sessionStorage?: boolean;
    /** Whether the login has a device for passkeys, which are saved with it. */
    readonly passkeys?: boolean;
    /**
     * What the login depends on besides its own source text, such as the user. A saved state is
     * reused only for the same values, which are stored only as a salted hash.
     */
    readonly inputs?: TLoginInputs;
    /**
     * Logs in. The page's storage state is saved when this resolves. Its source text is part of
     * what a saved state belongs to, so changing it logs in again.
     *
     * @param context - The page, identity and base URL, and the value of each input by its name.
     */
    login: (
        context: IStorageStateLoginContext & Readonly<Record<string, unknown>>,
    ) => Promise<void>;
}

/**
 * How a storage-state login runs: the browser settings it shares with the project, and how long it
 * may take. `withIdentities` fills these in from the project's `use` options and the test's timeout.
 *
 * @public
 */
export interface IStorageStateLoginOptions {
    /**
     * The settings of the login's browser context, such as `proxy` or `locale`.
     *
     * @remarks
     * `storageState`, `offline`, `javaScriptEnabled`, `recordHar` and `recordVideo` are ignored: a
     * login starts signed out, online and with JavaScript, and is not recorded.
     */
    readonly contextOptions?: BrowserContextOptions;
    /**
     * How long the caller waits, in milliseconds. The login gives up a little earlier, so that its
     * own error is reported. Unset or `0` means no limit.
     */
    readonly timeout?: number;
    /** The project's `actionTimeout`, in milliseconds. `0` means none. */
    readonly actionTimeout?: number;
    /** The project's `navigationTimeout`, in milliseconds. `0` means none. */
    readonly navigationTimeout?: number;
}

/**
 * Who a test can run as: the tokens and browser state of one user or service account.
 *
 * @public
 */
export interface IIdentity {
    /** The default credential. Shorthand for `credentials.default`; set one or the other. */
    readonly token?: ITokenProvider;
    /** Further credentials by name, for identities that call more than one API. */
    readonly credentials?: Readonly<Record<string, ITokenProvider>>;
    /** How to produce this identity's browser storage state, for UI tests. */
    readonly storageState?: IStorageStateProvider;
}

/**
 * Identities by name, as passed to `defineIdentities`.
 *
 * @public
 */
export type TIdentityMap = Readonly<Record<string, IIdentity>>;

/**
 * The identity names of an identity map, such as `"admin" | "viewer"`.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export type TIdentityName<TIdentities extends TIdentityMap> = Extract<keyof TIdentities, string>;

/**
 * The credential names that one identity declares: `"default"` when it has a `token`, plus the
 * keys of its `credentials`.
 *
 * @remarks
 * An identity typed only as {@link IIdentity} gives `string`.
 *
 * @typeParam TIdentity - The identity.
 *
 * @public
 */
export type TCredentialNameOf<TIdentity extends IIdentity> = IIdentity extends TIdentity
    ? string
    :
          | (TIdentity extends {
                /** The default credential. */
                readonly token: ITokenProvider;
            }
                ? 'default'
                : never)
          | (TIdentity extends {
                /** Further credentials by name. */
                readonly credentials: infer TCredentials;
            }
                ? Extract<keyof TCredentials, string>
                : never);

/**
 * Every credential name that some identity of a map declares.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export type TCredentialNameIn<TIdentities extends TIdentityMap> = {
    [TName in keyof TIdentities]: TCredentialNameOf<TIdentities[TName]>;
}[keyof TIdentities];

/**
 * The handle of one named identity, accepting only that identity's credential names.
 *
 * @typeParam TIdentities - The identity map.
 * @typeParam TName - The identity name.
 *
 * @public
 */
export type THandleOf<
    TIdentities extends TIdentityMap,
    TName extends TIdentityName<TIdentities>,
> = IIdentityHandle<TCredentialNameOf<TIdentities[TName]>>;

/**
 * Options for `defineIdentities`.
 *
 * @typeParam TName - The identity names.
 *
 * @public
 */
export interface IIdentitiesOptions<TName extends string = string> {
    /**
     * Where cached tokens and storage states are written. Keep it out of version control.
     *
     * @remarks
     * It cannot be a symbolic link, and inside the working directory neither can its parents. A
     * path outside the working directory is taken as a deliberate choice, so its parents may be.
     *
     * @defaultValue `"playwright/.auth/pw-booty-strap"`.
     */
    readonly directory?: string;
    /**
     * How long before expiry a token is renewed, in milliseconds.
     *
     * @defaultValue `60000`.
     */
    readonly refreshBefore?: number;
    /**
     * How long, in milliseconds, one token request (acquire or refresh) may take. After that the
     * request is aborted and fails with a timeout error, so that a hung token endpoint cannot
     * block the other workers that wait for the same token.
     *
     * @defaultValue `30000`.
     */
    readonly renewTimeout?: number;
    /**
     * Who API calls run as in tests that do not set `identity.api`: usually a user who may create
     * the data that tests need. Unset means nobody.
     */
    readonly defaultApiIdentity?: TName;
    /**
     * Who is signed in to the browser in tests that do not set `identity.ui`. Unset means nobody.
     *
     * @remarks
     * Playwright prepares the browser's login for every test, so tests that only call the API need
     * it too. It is saved and shared, so signing in happens once and not for each test.
     */
    readonly defaultUiIdentity?: TName;
    /**
     * The `fetch` that token requests are sent with.
     *
     * @defaultValue `globalThis.fetch`, read when a token is requested.
     */
    readonly fetch?: typeof globalThis.fetch;
}

/**
 * {@link IIdentitiesOptions} with every default filled in.
 *
 * @typeParam TName - The identity names.
 *
 * @public
 */
export interface IResolvedIdentitiesOptions<TName extends string = string>
    extends IIdentitiesOptions<TName> {
    /** Where cached tokens and storage states are written. */
    readonly directory: string;
    /** How long before expiry a token is renewed, in milliseconds. */
    readonly refreshBefore: number;
}

/**
 * The identities of a project, as returned by `defineIdentities`.
 *
 * @typeParam TIdentities - The identity map, inferred so that names and credential names are
 *   checked by the compiler.
 *
 * @public
 */
export interface IIdentities<TIdentities extends TIdentityMap = TIdentityMap> {
    /** The identities by name. */
    readonly identities: TIdentities;
    /** The options, with defaults filled in. */
    readonly options: IResolvedIdentitiesOptions<TIdentityName<TIdentities>>;
}

/**
 * Resolves identities to tokens and storage states for one worker.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IIdentityManager<TIdentities extends TIdentityMap = TIdentityMap> {
    /**
     * Returns the handle of a named identity.
     *
     * @param name - The identity name.
     * @returns The handle.
     */
    handle: <TName extends TIdentityName<TIdentities>>(
        name: TName,
    ) => THandleOf<TIdentities, TName>;
    /**
     * Returns the path of a fresh storage state file for an identity, logging in when needed.
     *
     * @param name - The identity name.
     * @param openBrowser - Gives the browser to log in with. It is not called when a saved login is
     *   still good.
     * @param baseURL - The project's `baseURL`, if it has one.
     * @param options - The project's browser settings and the time that the login may take.
     * @returns The file path, or `undefined` when the identity has no `storageState`.
     */
    storageStateFor: (
        name: TIdentityName<TIdentities>,
        openBrowser: () => Promise<Browser>,
        baseURL: string | undefined,
        options?: IStorageStateLoginOptions,
    ) => Promise<string | undefined>;
}

/**
 * The `auth` fixture: the handle of the test's API identity, plus access to the others.
 *
 * @remarks
 * When the test has no API identity, its own methods reject with a message that says how to choose
 * one; `as()` still works.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IAuthFixture<TIdentities extends TIdentityMap = TIdentityMap>
    extends IIdentityHandle<TCredentialNameIn<TIdentities>> {
    /**
     * Returns the handle of another identity, for tests that involve several users.
     *
     * @param name - The identity name.
     * @returns The handle.
     */
    as: <TName extends TIdentityName<TIdentities>>(name: TName) => THandleOf<TIdentities, TName>;
}

/**
 * Who a test runs as: one identity for API calls and one for the browser, so that an administrator
 * can create the data that another user then sees.
 *
 * @remarks
 * A side that is left out, or `undefined`, uses its own default from `defineIdentities`, and never
 * the other side.
 *
 * @example
 * ```ts
 * test.use({ identity: { api: 'admin', ui: 'viewer' } });
 * ```
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IIdentityChoice<TIdentities extends TIdentityMap = TIdentityMap> {
    /**
     * Who API calls run as: the `api` fixture, the typed `api` of pages, and the `auth` fixture.
     *
     * @defaultValue The `defaultApiIdentity` option, or nobody.
     */
    readonly api?: TIdentityName<TIdentities> | undefined;
    /**
     * Who is signed in to the browser. The identity needs a `storageState`, such as `uiLogin`;
     * without one, the browser keeps the project's own `storageState`.
     *
     * @defaultValue The `defaultUiIdentity` option, or nobody.
     */
    readonly ui?: TIdentityName<TIdentities> | undefined;
}

/**
 * The test-scoped fixtures and options that `withIdentities` adds.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IIdentityTestFixtures<TIdentities extends TIdentityMap = TIdentityMap> {
    /**
     * Who the test runs as. Set it with `test.use({ identity: { api: "admin", ui: "viewer" } })`.
     *
     * @remarks
     * Playwright replaces the whole value, so a `test.use` inside a `test.describe` does not keep
     * the sides of the one outside it.
     *
     * @defaultValue `{}`, which uses the defaults of `defineIdentities`.
     */
    readonly identity: IIdentityChoice<TIdentities>;
    /** The handle of the identity that API calls run as, `identity.api`. */
    readonly auth: IAuthFixture<TIdentities>;
}

/**
 * The worker-scoped fixtures that `withIdentities` adds.
 *
 * @typeParam TIdentities - The identity map.
 *
 * @public
 */
export interface IIdentityWorkerFixtures<TIdentities extends TIdentityMap = TIdentityMap> {
    /** Resolves identities for this worker, sharing cached tokens with the other workers. */
    readonly identities: IIdentityManager<TIdentities>;
}
