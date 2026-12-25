// The request contexts that the fixtures open themselves. Playwright gives them the settings of the
// test, such as `baseURL` and `extraHTTPHeaders`, also in a `beforeAll` hook.

import type { APIRequest, APIRequestContext, PlaywrightWorkerArgs } from '@playwright/test';
import type { IIdentityManager } from '../../auth/types.ts';
import { hasTokenFor } from '../client/index.ts';

/** What a new request context can be signed in with: a file of a saved login, or cookies. */
type TStorageState = NonNullable<Parameters<APIRequest['newContext']>[0]>['storageState'];

/**
 * The storage state of a request context that belongs to nobody yet. Playwright gives a context
 * without one the test's own `storageState`, and so the cookies of the browser's user.
 */
const SIGNED_OUT = { cookies: [], origins: [] };

/**
 * Opens a request context that shares no cookies with the browser or with another identity.
 *
 * @param playwright - Playwright.
 * @param storageState - What it is signed in with. Without it, nobody is signed in.
 * @returns The context, which the caller disposes of.
 */
export async function newApiContext(
    playwright: PlaywrightWorkerArgs['playwright'],
    storageState: TStorageState = SIGNED_OUT,
): Promise<APIRequestContext> {
    return playwright.request.newContext({ storageState });
}

/**
 * Closes request contexts, also when some of them could not be opened.
 *
 * @param contexts - The contexts.
 */
export async function disposeAll(contexts: Iterable<Promise<APIRequestContext>>): Promise<void> {
    const opened = await Promise.allSettled(contexts);
    await Promise.all(
        opened.map(async (result) =>
            result.status === 'fulfilled' ? result.value.dispose() : undefined,
        ),
    );
}

/** Who may need a saved login, and how to get it. */
export interface ILoginNeed {
    /** The slugs of every API. */
    readonly slugs: readonly string[];
    /** The worker's identities. */
    readonly identities: IIdentityManager;
    /** Signs somebody in, or finds their saved login. */
    readonly savedLogin: (name: string) => Promise<string | undefined>;
}

/**
 * Gives the saved login that somebody's API calls need. It is for APIs that know people by a session
 * cookie. An identity with a token for every API does not need it, so nobody waits for a browser to
 * sign in.
 *
 * @param need - The APIs and the identities.
 * @param name - The identity's name. Nobody, `undefined` or an empty string, has no login.
 * @returns The saved login, or `undefined` when it is not needed.
 */
export async function savedLoginIfNeeded(
    need: ILoginNeed,
    name: string | undefined,
): Promise<string | undefined> {
    const { slugs, identities, savedLogin } = need;
    if (name === undefined || name === '') {
        return undefined;
    }
    return slugs.every((slug) => hasTokenFor(identities.handle(name), slug))
        ? undefined
        : savedLogin(name);
}
