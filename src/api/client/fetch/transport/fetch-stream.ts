// Sends a request whose answer is read while it arrives. Playwright's request context gives an answer
// only when all of it is there, which for a stream may be never, so this uses Node's own `fetch`.

import type { APIRequestContext } from '@playwright/test';

/** One request, ready to send. */
interface IStreamRequest {
    /** Where it goes. */
    readonly target: URL;
    /** Its method. */
    readonly verb: string;
    /** Its body. */
    readonly data: Buffer | undefined;
    /** Its headers, credentials included. */
    readonly sent: Headers;
    /** Cancels it, and the reading of its answer. */
    readonly signal: AbortSignal;
}

/** A cookie of a request context. */
type TCookie = Awaited<ReturnType<APIRequestContext['storageState']>>['cookies'][number];

/**
 * Whether a browser would send a cookie to an address.
 *
 * @param cookie - The cookie.
 * @param url - The address.
 * @returns `true` when the domain, path, expiry and security of the cookie allow it.
 */
function isSentTo(cookie: TCookie, url: URL): boolean {
    const { domain, path, expires, secure } = cookie;
    const host = url.hostname;
    const isHost = domain.startsWith('.')
        ? host === domain.slice(1) || host.endsWith(domain)
        : host === domain;
    const folder = path.endsWith('/') ? path : `${path}/`;
    const isPath = `${url.pathname}/`.startsWith(folder);
    const isFresh = expires < 0 || expires > Date.now() / 1000;
    return isHost && isPath && isFresh && (!secure || url.protocol === 'https:');
}

/**
 * Turns an error of Node's `fetch`, which says only that it failed, into one that says why.
 *
 * @param error - What it rejected with.
 * @returns An error with the code and message of the cause.
 *
 * @internal
 */
export function networkError(error: unknown): Error {
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    const code = cause instanceof Error && 'code' in cause ? String(cause.code) : '';
    return new Error(`${code} ${cause instanceof Error ? cause.message : ''}`.trim());
}

/**
 * Sends a request, and gives its answer as soon as the headers are there. It has the cookies of a
 * request context, and nothing else that the context adds.
 *
 * @param request - The request.
 * @param context - The context to take the cookies from, or `undefined` to send none.
 * @returns The answer, with its body still to be read. Redirects are not followed.
 * @throws The signal's `reason` when it aborts, or else an error to describe with `transportError`.
 *
 * @internal
 */
export async function sendStreaming(
    request: IStreamRequest,
    context: APIRequestContext | undefined,
): Promise<Response> {
    const { target, verb, data, sent, signal } = request;
    const headers = new Headers(sent);
    const { cookies } = (await context?.storageState()) ?? { cookies: [] };
    const own = cookies
        .filter((cookie) => isSentTo(cookie, target))
        .map(({ name, value }) => `${name}=${value}`);
    const all = [headers.get('cookie') ?? '', ...own].filter((cookie) => cookie !== '');
    if (all.length > 0) {
        headers.set('cookie', all.join('; '));
    }
    signal.throwIfAborted();
    try {
        return await fetch(target, {
            method: verb,
            headers,
            redirect: 'manual',
            signal,
            ...(data === undefined ? {} : { body: new Uint8Array(data) }),
        });
    } catch (error: unknown) {
        signal.throwIfAborted();
        throw networkError(error);
    }
}
