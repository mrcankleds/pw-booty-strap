// Logs identities in through the browser, once, and saves their storage states.

import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Browser, BrowserContext, BrowserContextOptions } from '@playwright/test';
import { writeFileAtomic, isMissingPathError } from '../../lib/files/index.ts';
import { readSessions, withSessions } from '../../lib/session-storage.ts';
import { acquireLock } from '../internal/file-lock.ts';
import { preparePrivateDirectory } from '../internal/private-files.ts';
import { assertSafeName, isRecord, resolveSecret } from '../internal/shared.ts';
import { definedOnly } from '../../lib/values/index.ts';
import { isTotp } from '../providers/totp.ts';
import { loginError } from './login-error.ts';
import { limitFailures } from './limit-failures.ts';
import { installPasskeys } from './passkeys.ts';
import { stopRecording } from './stop-recording.ts';
import { hashWithStoreSalt, type TokenStore } from './token-store/index.ts';
import type {
    IAuthLogger,
    IIdentityHandle,
    IStorageStateLoginOptions,
    IStorageStateProvider,
} from '../types.ts';

/** After how long a storage-state lock file is treated as abandoned. */
const STATE_LOCK_STALE_AFTER = 120_000;

/** How long to wait for another process that is logging in. */
const STATE_LOCK_TIMEOUT = 120_000;

/**
 * The part of the caller's timeout that a login does not use, so that the browser context can be
 * closed and the error reported before the caller gives up: a tenth, and at most two seconds.
 */
const RESERVE = { share: 0.1, max: 2000 } as const;

/**
 * How long, in milliseconds, before the end of the login an action gives up. It must be longer than
 * {@link ACTION_LIMIT_INTERVAL}, so that the action's own error comes first.
 */
const ACTION_MARGIN = 250;

/** How often, in milliseconds, the time that actions may take is shortened to the time left. */
const ACTION_LIMIT_INTERVAL = 100;

/** How long, in milliseconds, to wait for the login's browser context to close. */
const CLOSE_TIMEOUT = 1000;

/** The state that every login starts with. */
const SIGNED_OUT = { cookies: [], origins: [] };

/** When a login has to be over. */
interface ILoginLimit {
    /** The time that the login has in all, in milliseconds. */
    readonly after: number;
    /** When that time ends, in epoch milliseconds. */
    readonly at: number;
}

/**
 * What {@link StorageStateLogins} works with.
 *
 * @internal
 */
export interface IStorageStateLoginsOptions {
    /** The identities directory. States are written to its `state` folder. */
    readonly directory: string;
    /** The store whose secret salt hashes the cache key. */
    readonly store: TokenStore;
    /** Where messages go. */
    readonly log: IAuthLogger;
    /** The clock in epoch milliseconds, used to judge how old a file is. */
    readonly clock: () => number;
}

/**
 * Who logs in, how, and in which browser.
 *
 * @internal
 */
export interface IStorageStateRequest {
    /** The handle of the identity. */
    readonly identity: IIdentityHandle;
    /** Its storage-state provider. */
    readonly provider: IStorageStateProvider;
    /** Gives the browser to log in with. It is called only when somebody has to log in. */
    readonly openBrowser: () => Promise<Browser>;
    /** The project's `baseURL`, if it has one. */
    readonly baseURL: string | undefined;
    /** The project's settings and time limits. */
    readonly options: IStorageStateLoginOptions | undefined;
}

/**
 * Reads the cookies of a storage state.
 *
 * @param content - The state as JSON text.
 * @returns The cookies, or `undefined` when the text is not a storage state.
 */
function cookiesOf(content: string): readonly Record<string, unknown>[] | undefined {
    let parsed: unknown;
    try {
        parsed = JSON.parse(content);
    } catch {
        return undefined;
    }
    if (!isRecord(parsed) || !Array.isArray(parsed['cookies'])) {
        return undefined;
    }
    const cookies: unknown[] = parsed['cookies'];
    return cookies.filter(isRecord);
}

/**
 * Whether the cookies of a storage-state file still sign somebody in, as far as their dates tell.
 *
 * @remarks
 * Without a name, only cookies that scripts cannot read count. A session cookie should be one, and
 * those of analytics, which often last for a minute, are not.
 *
 * @param content - The file's text.
 * @param sessionCookie - The name of the cookie that keeps the user signed in, if it is known.
 * @param now - The current time in epoch milliseconds.
 * @returns `true` when the file parses and no such cookie has expired.
 */
function isStillSignedIn(content: string, sessionCookie: string | undefined, now: number): boolean {
    const cookies = cookiesOf(content)?.filter(({ name, httpOnly }) =>
        sessionCookie === undefined ? httpOnly === true : name === sessionCookie,
    );
    return (
        cookies?.every(
            ({ expires }) => typeof expires !== 'number' || expires <= 0 || expires * 1000 > now,
        ) ?? false
    );
}

/**
 * Normalises a `baseURL` so that equivalent spellings share a cache key.
 *
 * @remarks
 * A trailing slash stays, because it decides where a relative path leads: from `/tenant/`, `login` is
 * `/tenant/login`, and from `/tenant` it is `/login`.
 *
 * @param baseURL - The project's `baseURL`, if it has one.
 * @returns The parsed `href` (lower-case scheme and host, default port dropped), the text itself
 *   when it is not a URL, or the empty string when there is none.
 */
function normaliseBaseUrl(baseURL: string | undefined): string {
    return baseURL === undefined ? '' : (URL.parse(baseURL)?.href ?? baseURL);
}

/**
 * Works out when a login has to be over.
 *
 * @param timeout - The caller's own timeout in milliseconds. Absent or `0` means none.
 * @returns The limit, a little before the caller's, or `undefined` when there is none.
 */
function limitOf(timeout: number | undefined): ILoginLimit | undefined {
    if (timeout === undefined || timeout <= 0) {
        return undefined;
    }
    const after = Math.ceil(timeout - Math.min(timeout * RESERVE.share, RESERVE.max));
    return { after, at: Date.now() + after };
}

/**
 * The time that is left for a login.
 *
 * @param limit - When the login has to be over.
 * @returns The time in milliseconds, never negative.
 */
function timeLeft(limit: ILoginLimit): number {
    return Math.max(limit.at - Date.now(), 0);
}

/**
 * Waits for work, but not for ever.
 *
 * @remarks
 * The work itself is not stopped. When it fails later, that failure is ignored.
 *
 * @typeParam T - What the work produces.
 * @param work - The work.
 * @param milliseconds - How long to wait, or `undefined` to wait until the work settles.
 * @param message - The message of the error when the time is up.
 * @returns What the work produced.
 * @throws Error when the time is up, or whatever the work rejects with.
 */
async function settleWithin<T>(
    work: Promise<T>,
    milliseconds: number | undefined,
    message: string,
): Promise<T> {
    if (milliseconds === undefined) {
        return work;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(new Error(message));
        }, milliseconds);
    });
    try {
        return await Promise.race([work, expired]);
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Makes every action of a login give up before the login does, so that the user reads which
 * locator was not found rather than that the time was up.
 *
 * @remarks
 * Playwright's default timeout counts from the start of each action, so one value for the whole
 * login would let a late action outlast it. The value is therefore kept equal to the time left. A
 * timeout that the login passes to an action itself still wins.
 *
 * @param context - The login's browser context.
 * @param limit - When the login has to be over, if it has a limit.
 * @param options - The project's `actionTimeout` and `navigationTimeout`, which can only be shorter.
 * @returns A function that stops the updates.
 */
function limitActions(
    context: BrowserContext,
    limit: ILoginLimit | undefined,
    options: IStorageStateLoginOptions,
): () => void {
    /**
     * Shortens a configured timeout to the time left.
     *
     * @param configured - The configured timeout, where `0` means none.
     * @returns The timeout to use. It is `0` only when there is no limit at all.
     */
    const capped = (configured: number): number => {
        if (limit === undefined) {
            return configured;
        }
        const left = Math.max(timeLeft(limit) - ACTION_MARGIN, 1);
        return configured > 0 ? Math.min(configured, left) : left;
    };
    /** Applies the time left to the actions that start from now on. */
    const update = (): void => {
        context.setDefaultTimeout(capped(options.actionTimeout ?? 0));
        context.setDefaultNavigationTimeout(capped(options.navigationTimeout ?? 0));
    };
    update();
    if (limit === undefined) {
        return () => undefined;
    }
    const timer = setInterval(update, ACTION_LIMIT_INTERVAL);
    return () => {
        clearInterval(timer);
    };
}

/**
 * Builds the options of the login's browser context from those of the project.
 *
 * @remarks
 * A login always starts signed out, online and with JavaScript, whatever the test that needs it
 * uses. It is never recorded, because a recording would hold the password.
 *
 * @param given - The project's settings.
 * @param baseURL - The project's `baseURL`, if it has one.
 * @returns The options for `browser.newContext`.
 */
function contextOptionsOf(
    given: BrowserContextOptions | undefined,
    baseURL: string | undefined,
): BrowserContextOptions {
    return {
        ...definedOnly({ ...given, baseURL, recordHar: undefined, recordVideo: undefined }),
        storageState: SIGNED_OUT,
        offline: false,
        javaScriptEnabled: true,
    };
}

/**
 * Builds the functions that a login gets for its `totp` inputs.
 *
 * @param provider - The login.
 * @param secrets - Receives each code, so that no error repeats it.
 * @returns The functions by the name of their input.
 */
function codesOf(
    provider: IStorageStateProvider,
    secrets: string[],
): Readonly<Record<string, () => Promise<string>>> {
    return Object.fromEntries(
        Object.entries(provider.inputs ?? {}).flatMap(([name, input]) => {
            if (!isTotp(input)) {
                return [];
            }
            /**
             * Makes the code of this moment.
             *
             * @returns The code.
             */
            const code = async (): Promise<string> => {
                const made = await input();
                secrets.push(made);
                return made;
            };
            return [[name, code]];
        }),
    );
}

/**
 * Logs identities in through the browser and keeps their storage states, for one worker.
 *
 * @remarks
 * A state is saved to `<directory>/state/<identity>.<hash>.json` under a cross-process lock, so
 * that workers and processes log in once. It is reused while it is younger than the provider's
 * `maxAge` and its session cookie has not expired.
 *
 * The hash is keyed with the store's secret salt and covers everything that decides who is logged
 * in, and where:
 *
 * - the normalised `baseURL`, so that staging and production never share cookies;
 * - the source text of the login function, its options and its `inputs`, so that a login changed
 *   from one user to another is never answered with the first user's state;
 * - the settings `httpCredentials`, `extraHTTPHeaders` and `clientCertificates`, which can sign
 *   somebody in or choose a tenant, and `locale`, which sites often save with the login
 *
 * The other settings, such as the viewport, user agent or proxy, change how the site is shown or
 * reached but not who is logged in. They are left out so that projects for several browsers and
 * devices share one login.
 *
 * @example
 * ```ts
 * const logins = new StorageStateLogins({ directory, store, log, clock: Date.now });
 * const file = await logins.fileFor({ identity, provider, browser, baseURL, options: undefined });
 * ```
 *
 * @internal
 */
export class StorageStateLogins {
    /** The directory, salt, logger and clock to use. */
    private readonly settings: IStorageStateLoginsOptions;
    /** Logins in progress, by `<identity>.<hash>`. */
    private readonly pending = new Map<string, Promise<string>>();
    /** The values that each login is given. */
    private readonly inputs = new Map<
        IStorageStateProvider,
        Promise<Readonly<Record<string, string>>>
    >();

    /**
     * Creates the logins of one worker.
     *
     * @param settings - The directory, salt, logger and clock to use.
     */
    public constructor(settings: IStorageStateLoginsOptions) {
        this.settings = settings;
    }

    /**
     * Returns the path of a fresh storage state file, logging in through the browser when the saved
     * one is missing or stale.
     *
     * @remarks
     * The login runs in a fresh browser context, under a lock, so that workers and processes log
     * in once. The state is saved with IndexedDB. When `options.timeout` is given, the login gives up a little before it, and its actions
     * a little before that, so that the first error is the one that is reported.
     *
     * @param request - Who logs in, how, and in which browser.
     * @returns The absolute file path.
     * @throws Error naming the identity and the failed step when the login fails, when it takes too
     *   long, when one of the provider's `inputs` has no value, or when it has failed too often in
     *   this run. It never holds what the login typed.
     */
    public async fileFor(request: IStorageStateRequest): Promise<string> {
        const limit = limitOf(request.options?.timeout);
        const { name } = request.identity;
        assertSafeName('identity', name);
        const key = `${name}.${await this.hashOf(request)}`;
        const pending = this.pending.get(key);
        if (pending !== undefined) {
            return pending;
        }
        const work = this.produceState(key, request, limit).finally(() => this.pending.delete(key));
        this.pending.set(key, work);
        return work;
    }

    /**
     * Hashes everything that decides who a login signs in, and where.
     *
     * @param request - The login.
     * @returns The hash, which reveals nothing of what went into it.
     * @throws Error when one of the provider's `inputs` has no value.
     */
    private async hashOf(request: IStorageStateRequest): Promise<string> {
        const { provider, options } = request;
        const { httpCredentials, extraHTTPHeaders, clientCertificates, locale } =
            options?.contextOptions ?? {};
        return hashWithStoreSalt(this.settings.store, [
            normaliseBaseUrl(request.baseURL),
            provider.login.toString(),
            provider.maxAge,
            provider.sessionStorage,
            provider.passkeys,
            await this.inputsOf(request),
            httpCredentials,
            extraHTTPHeaders,
            clientCertificates,
            locale,
        ]);
    }

    /**
     * Reads the values that a login is given. Each is read once per worker, because it may come from
     * a slow place, such as a password manager.
     *
     * @param request - The login.
     * @returns The values by name.
     * @throws Error when one of them has no value.
     */
    private async inputsOf(
        request: IStorageStateRequest,
    ): Promise<Readonly<Record<string, string>>> {
        const { provider, identity } = request;
        const known = this.inputs.get(provider);
        if (known !== undefined) {
            return known;
        }
        const read = Promise.all(
            Object.entries(provider.inputs ?? {}).map(
                async ([name, value]): Promise<[string, string]> => {
                    const label = `"${name}" for the login of the identity "${identity.name}"`;
                    // A code changes all the time, so its secret stands for it.
                    return [name, await resolveSecret(isTotp(value) ? value.secret : value, label)];
                },
            ),
        ).then((entries) => Object.fromEntries(entries));
        this.inputs.set(provider, read);
        return read;
    }

    /**
     * Whether the saved storage state exists and is still fresh.
     *
     * @param file - The state file.
     * @param provider - The login that made it.
     * @returns `true` when it can be reused.
     */
    private async stateIsFresh(file: string, provider: IStorageStateProvider): Promise<boolean> {
        const { clock } = this.settings;
        try {
            const { mtimeMs } = await stat(file);
            if (clock() - mtimeMs >= provider.maxAge) {
                return false;
            }
            return isStillSignedIn(await readFile(file, 'utf8'), provider.sessionCookie, clock());
        } catch (error) {
            if (isMissingPathError(error)) {
                return false;
            }
            throw error;
        }
    }

    /**
     * Reuses or produces an identity's storage state under the cross-process lock.
     *
     * @param key - The cache key, `<identity>.<hash>`, which is also the file name.
     * @param request - The login.
     * @param limit - When the login has to be over, if it has a limit.
     * @returns The state file path.
     * @throws Error when the login fails, or the lock is not free in time.
     */
    private async produceState(
        key: string,
        request: IStorageStateRequest,
        limit: ILoginLimit | undefined,
    ): Promise<string> {
        const { directory, clock, log } = this.settings;
        const { provider } = request;
        const folder = resolve(await preparePrivateDirectory(directory, 'state'));
        const file = join(folder, `${key}.json`);
        if (await this.stateIsFresh(file, provider)) {
            return file;
        }
        const release = await acquireLock(`${file}.lock`, {
            staleAfter: STATE_LOCK_STALE_AFTER,
            timeout:
                limit === undefined
                    ? STATE_LOCK_TIMEOUT
                    : Math.min(STATE_LOCK_TIMEOUT, timeLeft(limit)),
            clock,
            log,
            label: `"${request.identity.name}" storage state`,
        });
        try {
            // Another worker may have logged in while this one waited for the lock.
            if (await this.stateIsFresh(file, provider)) {
                return file;
            }
            const failures = join(folder, `${key}.failed`);
            // A unique temporary file, created with mode 0600 and removed on failure.
            const state = await limitFailures(failures, clock, async () =>
                this.logIn(request, limit),
            );
            await writeFileAtomic(file, state, { mode: 0o600 });
            const { sessionCookie } = provider;
            if (
                sessionCookie !== undefined &&
                cookiesOf(state)?.some(({ name }) => name === sessionCookie) !== true
            ) {
                log.warn(
                    `The login of "${request.identity.name}" set no cookie called "${sessionCookie}", so nothing tells when it expires. Check \`sessionCookie\` in its \`uiLogin\`.`,
                );
            }
            return file;
        } finally {
            await release();
        }
    }

    /**
     * Logs in within a browser context of its own.
     *
     * @param request - The login.
     * @param limit - When the login has to be over, if it has a limit.
     * @returns The storage state as JSON text.
     * @throws Error when the login fails or is not over in time.
     */
    private async logIn(
        request: IStorageStateRequest,
        limit: ILoginLimit | undefined,
    ): Promise<string> {
        const { openBrowser, baseURL, identity, options } = request;
        const context = await (await openBrowser()).newContext(
            contextOptionsOf(options?.contextOptions, baseURL),
        );
        const stop =
            options === undefined ? () => undefined : limitActions(context, limit, options);
        try {
            return await settleWithin(
                this.signIn(context, request),
                limit === undefined ? undefined : timeLeft(limit),
                `The login of the identity "${identity.name}" did not finish within ` +
                    `${String(limit?.after)} ms, including any wait for another worker. End it by ` +
                    'waiting for something that appears once signed in, or raise the `timeout` of ' +
                    'the tests.',
            );
        } finally {
            stop();
            await this.closeQuietly(context);
        }
    }

    /**
     * Runs the provider's login and reads the state that it left.
     *
     * @param context - The login's browser context.
     * @param request - The login.
     * @returns The storage state as JSON text.
     * @throws Error naming the identity and the step when the login fails.
     */
    private async signIn(context: BrowserContext, request: IStorageStateRequest): Promise<string> {
        const { identity, provider, baseURL } = request;
        await stopRecording(context);
        if (provider.passkeys === true) {
            await installPasskeys(context);
        }
        const inputs = await this.inputsOf(request);
        const secrets = Object.values(inputs);
        const codes = codesOf(provider, secrets);
        try {
            const page = await context.newPage();
            await provider.login({ ...inputs, ...codes, page, identity, baseURL });
        } catch (error) {
            throw loginError(identity.name, error, secrets);
        }
        return JSON.stringify(await this.stateOf(context, request));
    }

    /**
     * Reads what a login left in its browser context.
     *
     * @param context - The login's browser context.
     * @param request - The login.
     * @returns The storage state, with what the provider asks for besides.
     */
    private async stateOf(context: BrowserContext, request: IStorageStateRequest) {
        const { log } = this.settings;
        const { identity, provider } = request;
        const state = await context.storageState({
            indexedDB: true,
            ...(provider.passkeys === true ? { credentials: true } : {}),
        });
        if (provider.sessionStorage !== true) {
            return state;
        }
        const sessions = await readSessions(context);
        if (sessions.size === 0) {
            log.warn(
                `The login of "${identity.name}" left nothing in sessionStorage. End it by waiting for something that appears once signed in, or remove \`sessionStorage\` from its \`uiLogin\`.`,
            );
        }
        return withSessions(state, sessions);
    }

    /**
     * Closes a login's browser context. A failure or a long wait is only logged, so that it never
     * takes the place of the login's own error.
     *
     * @param context - The browser context.
     */
    private async closeQuietly(context: BrowserContext): Promise<void> {
        try {
            await settleWithin(context.close(), CLOSE_TIMEOUT, 'It took too long.');
        } catch {
            this.settings.log.debug('The browser context of a login did not close cleanly.');
        }
    }
}
