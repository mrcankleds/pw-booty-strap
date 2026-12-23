// Turns Playwright's responses into standard ones, and waits on them in a way that a caller's
// `AbortSignal` can cut short without leaking a response or a request context.

import { request as playwrightRequest } from '@playwright/test';
import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * Creates a request context that holds none of the test's credentials, for a redirect that leaves
 * the origin.
 *
 * @remarks
 * Playwright Test fills every option that is not given from `use`, so each option that can carry
 * a credential is given here, empty. The others, such as `proxy`, `ignoreHTTPSErrors` and
 * `userAgent`, are still taken from `use`. Client certificates are too: they name their origin.
 *
 * @returns The context, for the caller to dispose.
 */
export async function newCleanContext(): Promise<APIRequestContext> {
    const options = { extraHTTPHeaders: {}, storageState: { cookies: [], origins: [] } };
    // The key must be present with no value. Playwright's type cannot say so under
    // `exactOptionalPropertyTypes`, and any real value would answer another origin's challenge.
    Reflect.set(options, 'httpCredentials', undefined);
    return playwrightRequest.newContext(options);
}

/** Statuses for which a `Response` must not have a body. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([101, 204, 205, 304]);

/**
 * The error that an aborted signal rejects with: its `reason` when that is an `Error`, as it is
 * for `AbortController.abort()` and `AbortSignal.timeout()`, otherwise a standard `AbortError`.
 *
 * @param signal - An aborted signal.
 * @returns The rejection reason.
 */
function abortError(signal: AbortSignal): Error {
    return signal.reason instanceof Error
        ? signal.reason
        : new DOMException('This operation was aborted', 'AbortError');
}

/** A response or request context: something to release after use. */
interface IDisposable {
    /** Releases it. */
    readonly dispose: () => Promise<void>;
}

/**
 * Disposes a response or request context, ignoring failure: it may already be closed.
 *
 * @param resource - What to dispose.
 * @returns A promise that always resolves.
 */
export async function discard(resource: IDisposable): Promise<void> {
    try {
        await resource.dispose();
    } catch {
        // Nothing depends on it any more.
    }
}

/**
 * Waits for a resource, but gives up as soon as a signal aborts, and disposes the resource if it
 * arrives after that.
 *
 * @typeParam T - The resource's type.
 * @param promise - The work in flight. It is always handled, even if the signal has already
 *   aborted, so that nothing leaks or rejects unhandled.
 * @param signal - The caller's signal.
 * @returns What the promise resolves with.
 * @throws The signal's `reason`, if it aborts first.
 */
export async function raceAbort<T extends IDisposable>(
    promise: Promise<T>,
    signal: AbortSignal,
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const onAbort = (): void => {
            reject(abortError(signal));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            (value) => {
                signal.removeEventListener('abort', onAbort);
                if (signal.aborted) {
                    void discard(value);
                    reject(abortError(signal));
                } else {
                    resolve(value);
                }
            },
            (error: unknown) => {
                signal.removeEventListener('abort', onAbort);
                reject(error instanceof Error ? error : new Error(String(error)));
            },
        );
        if (signal.aborted) {
            onAbort();
        }
    });
}

/**
 * Copies a native response into a standard `Response` and always disposes the native one.
 *
 * @param native - Playwright's response.
 * @returns The standard response; its body is `null` for null-body statuses and empty bodies.
 */
export async function toResponse(native: APIResponse): Promise<Response> {
    try {
        // Playwright has already decoded the body, so these headers would now be wrong.
        const headers = native
            .headersArray()
            .filter(
                ({ name }) =>
                    !['content-encoding', 'content-length', 'transfer-encoding'].includes(
                        name.toLowerCase(),
                    ),
            )
            .map(({ name, value }): [string, string] => [name, value]);
        const status = native.status();
        const bytes = NULL_BODY_STATUSES.has(status) ? undefined : await native.body();
        return new Response(
            bytes === undefined || bytes.length === 0 ? null : new Uint8Array(bytes),
            {
                status,
                statusText: native.statusText(),
                headers,
            },
        );
    } finally {
        await discard(native);
    }
}
