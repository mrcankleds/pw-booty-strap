// Sends a request one hop at a time and follows redirects by hand, because Playwright would
// resend the credentials to wherever a redirect points. A hop to another origin loses its
// credentials and goes through a clean request context.

import type { APIRequestContext } from '@playwright/test';
import { applyCredentials, type IResolvedCredential } from '../fetch-credentials.ts';
import { discard, newCleanContext, raceAbort, toResponse } from './fetch-response.ts';
import { sendStreaming } from './fetch-stream.ts';
import { transportError } from './transport-error.ts';

/** Statuses that carry a `Location` to follow. */
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

/** The most redirects that are followed, as in the Fetch specification. */
const MAX_REDIRECTS = 20;

/**
 * Resolves a redirect's `Location`, without quoting it when it is invalid.
 *
 * @param location - The header's value.
 * @param from - The URL that redirected.
 * @param request - A description of the request that holds no secrets.
 * @returns The next URL.
 * @throws A `TypeError` that has neither URL, which the platform's own error would hold.
 */
function redirectTarget(location: string, from: URL, request: string): URL {
    try {
        return new URL(location, from);
    } catch {
        throw new TypeError(`${request} was redirected to an invalid Location.`);
    }
}

/**
 * Removes credential parameters from a URL's query.
 *
 * @remarks
 * Names are compared decoded and without regard to case, as some servers read them that way. The
 * other parameters keep their exact text, because `URLSearchParams` would re-encode them and so
 * break a signed URL, such as a redirect to object storage.
 *
 * @param url - The URL, changed in place.
 * @param keys - The lower-cased names to remove.
 */
function removeQueryKeys(url: URL, keys: ReadonlySet<string>): void {
    const pairs = url.search.slice(1).split('&');
    const kept = pairs.filter((pair) => {
        const name = new URLSearchParams(pair).keys().next().value;
        return name === undefined || !keys.has(name.toLowerCase());
    });
    if (kept.length < pairs.length) {
        url.search = kept.length === 0 ? '' : `?${kept.join('&')}`;
    }
}

/** What one fetch needs to send its request and follow its redirects. */
export interface IAttemptContext {
    /** The context that sends requests to the API's own origin. */
    readonly request: APIRequestContext;
    /** The API's base URL. */
    readonly base: URL;
    /** The first request's URL. */
    readonly url: URL;
    /** The first request's method. */
    readonly method: string;
    /** The request as the caller built it. */
    readonly outgoing: Request;
    /** The first request's headers, without credentials. */
    readonly headers: Headers;
    /** The first request's body, if it has one. */
    readonly buffered: Buffer | undefined;
    /** A description of the request that is safe to show in errors. */
    readonly label: string;
    /** Lowercase header names that a redirect to another origin must lose. */
    readonly sensitiveHeaders: ReadonlySet<string>;
    /** Lowercase query keys that a redirect to another origin must lose. */
    readonly queryKeys: ReadonlySet<string>;
    /** Whether to give the answer before all of it is there. */
    readonly isStream: boolean;
    /**
     * Is given each answer to the request itself, but none to a `GET` that a redirect led to.
     *
     * @param response - The answer, whose body must be left unread. Just before the request is
     *   sent, also when it is sent again, `undefined`: an earlier answer no longer tells how it
     *   ended.
     */
    readonly onAnswer: (response: Response | undefined) => void;
}

/** What changes from hop to hop while redirects are followed by hand. */
interface IRedirectState {
    /** Where the next request goes. */
    target: URL;
    /** The next request's method. */
    verb: string;
    /** The next request's body. */
    data: Buffer | undefined;
    /** The next request's headers, credentials included. */
    readonly sent: Headers;
}

/** The outcome of an attempt. */
export interface IAttemptResult {
    /** The final response. */
    readonly response: Response;
    /** Whether it came from the API's own origin. */
    readonly own: boolean;
}

/**
 * Describes a hop for errors.
 *
 * @param label - The description of the first request.
 * @param hop - The number of redirects followed so far.
 * @param external - Whether the hop goes to another origin than the first request.
 * @returns A description that is safe to show.
 */
function hopLabel(label: string, hop: number, external: boolean): string {
    if (hop === 0) {
        return label;
    }
    return `${label}, after a redirect ${external ? 'to another origin' : 'within the origin'},`;
}

/**
 * Sends one hop of a request, without following its redirect.
 *
 * @param context - What the fetch needs to send.
 * @param state - The hop's target, method, body and headers.
 * @param cleanContexts - The temporary contexts so far, one per foreign origin, so that a chain
 *   within another origin keeps that origin's cookies. A new one is added when needed.
 * @param hop - The number of redirects followed so far.
 * @returns The response.
 * @throws An error that is safe to show when the request fails or is aborted.
 */
async function sendHop(
    context: IAttemptContext,
    state: IRedirectState,
    cleanContexts: Map<string, APIRequestContext>,
    hop: number,
): Promise<Response> {
    const { signal } = context.outgoing;
    const external = state.target.origin !== context.url.origin;
    const where = hopLabel(context.label, hop, external);
    /**
     * Replaces an error from this hop with one that is safe to show.
     *
     * @param error - What was thrown.
     * @returns Never; it always throws.
     */
    const fail = (error: unknown): never => {
        throw transportError(error, where);
    };
    if (context.isStream) {
        const jar = external ? undefined : context.request;
        return sendStreaming({ ...state, signal }, jar).catch((error: unknown) => {
            signal.throwIfAborted();
            return fail(error);
        });
    }
    let via = context.request;
    if (external) {
        via =
            cleanContexts.get(state.target.origin) ??
            (await raceAbort(newCleanContext().catch(fail), signal));
        cleanContexts.set(state.target.origin, via);
    }
    signal.throwIfAborted();
    // Redirects are followed here, because Playwright would resend the credentials.
    const native = via
        .fetch(state.target.toString(), {
            method: state.verb,
            headers: Object.fromEntries(state.sent),
            ...(state.data === undefined ? {} : { data: state.data }),
            failOnStatusCode: false,
            maxRedirects: 0,
        })
        .catch(fail);
    const received = await raceAbort(native, signal);
    return toResponse(received).catch(fail);
}

/**
 * Reads where a response redirects to, if it should be followed.
 *
 * @param redirect - The request's redirect mode.
 * @param response - The response.
 * @returns The `Location` header, or `undefined` if the response is the final one.
 */
function redirectLocation(redirect: Request['redirect'], response: Response): string | undefined {
    const location = response.headers.get('location');
    if (redirect === 'manual' || !REDIRECT_STATUSES.has(response.status)) {
        return undefined;
    }
    return location ?? undefined;
}

/**
 * Rejects a redirect that the request's mode or the hop limit forbids.
 *
 * @param context - What the fetch needs to send.
 * @param hop - The number of redirects followed so far.
 * @throws A `TypeError` when redirects are an error or there have been too many.
 */
function assertMayRedirect(context: IAttemptContext, hop: number): void {
    if (context.outgoing.redirect === 'error') {
        throw new TypeError(`${context.label} was redirected.`);
    }
    if (hop >= MAX_REDIRECTS) {
        throw new TypeError(`${context.label} was redirected too many times.`);
    }
}

/**
 * Applies the method and body change that some redirects require.
 *
 * @param state - The state to change in place.
 * @param status - The redirect's status.
 */
function rewriteForRedirect(state: IRedirectState, status: number): void {
    const toGet =
        (status === 303 && state.verb !== 'HEAD') ||
        ((status === 301 || status === 302) && state.verb === 'POST');
    if (toGet) {
        state.verb = 'GET';
        state.data = undefined;
        state.sent.delete('content-type');
    }
}

/**
 * Reads the last part of an address, which names the item there.
 *
 * @param url - The address.
 * @returns The part, whether or not a slash follows it, or `undefined` when there is none.
 */
function lastPart(url: URL): string | undefined {
    return url.pathname.split('/').findLast((part) => part !== '');
}

/**
 * Whether following a redirect would delete something else than was asked for. Some servers answer
 * the `DELETE` of an item by leading to the whole list, and a `DELETE` there can empty it.
 *
 * @param state - The state, with the method that the next request would have.
 * @param next - The redirect target.
 * @returns `true` for a `DELETE` at an address that does not end in the same item.
 */
function deletesSomethingElse(state: IRedirectState, next: URL): boolean {
    return state.verb === 'DELETE' && lastPart(state.target) !== lastPart(next);
}

/**
 * Removes credentials from a request that leaves the first request's or the API's origin.
 *
 * @param context - What the fetch needs to send.
 * @param state - The state, whose headers change in place.
 * @param next - The redirect target, whose query and user info change in place.
 */
function stripForeignCredentials(context: IAttemptContext, state: IRedirectState, next: URL): void {
    if (next.origin === context.url.origin && next.origin === context.base.origin) {
        return;
    }
    for (const name of context.sensitiveHeaders) {
        state.sent.delete(name);
    }
    removeQueryKeys(next, context.queryKeys);
    // Playwright would turn these into an Authorization header.
    next.username = '';
    next.password = '';
}

/**
 * Sends the request with the given credentials, following redirects by hand. A `DELETE` is not
 * repeated at the address of something else: the redirect is then the final response.
 *
 * @param context - What the fetch needs to send.
 * @param credentials - The credentials to apply.
 * @returns The final response, and whether it came from the API's own origin.
 */
export async function attempt(
    context: IAttemptContext,
    credentials: readonly IResolvedCredential[],
): Promise<IAttemptResult> {
    const state: IRedirectState = {
        target: new URL(context.url),
        verb: context.method,
        data: context.buffered,
        sent: new Headers(context.headers),
    };
    applyCredentials(credentials, state.target, state.sent);
    // One per origin, so that a chain within another origin keeps that origin's cookies.
    const cleanContexts = new Map<string, APIRequestContext>();
    try {
        for (let hop = 0; ; hop += 1) {
            const isRequestItself = state.verb === context.method;
            if (isRequestItself) {
                context.onAnswer(undefined);
            }
            const response = await sendHop(context, state, cleanContexts, hop);
            if (isRequestItself) {
                context.onAnswer(response);
            }
            const location = redirectLocation(context.outgoing.redirect, response);
            if (location === undefined) {
                return { response, own: state.target.origin === context.base.origin };
            }
            assertMayRedirect(context, hop);
            context.outgoing.signal.throwIfAborted();
            const next = redirectTarget(location, state.target, context.label);
            rewriteForRedirect(state, response.status);
            if (deletesSomethingElse(state, next)) {
                return { response, own: state.target.origin === context.base.origin };
            }
            stripForeignCredentials(context, state, next);
            if (context.isStream) {
                await response.body?.cancel();
            }
            state.target = next;
        }
    } finally {
        await Promise.all([...cleanContexts.values()].map(discard));
    }
}
