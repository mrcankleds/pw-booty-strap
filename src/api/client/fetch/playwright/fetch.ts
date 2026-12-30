// A standard `fetch` that sends requests through Playwright's `APIRequestContext`, applying the
// credentials of the security schemes that each operation lists. Credential values are never
// logged and never appear in error messages.

import type { APIRequestContext } from '@playwright/test';
import { LOGGER } from '../../../../log/index.ts';
import { followsTemplate } from '../../../path-pattern.ts';
import { observed, type TCallObserver } from '../call-observer.ts';
import {
    recording,
    rejecting,
    resolveGroup,
    sensitiveNames,
    withoutGiven,
    type IResolvedCredential,
    type THandedOut,
} from '../fetch-credentials.ts';
import { attempt, type IAttemptContext, type IAttemptResult } from '../transport/index.ts';
import type { ICredentialContext, TCredential, TSecurityScheme } from '../../../types/index.ts';
import type { IOperationMeta } from '../../../types/index.ts';

/**
 * The logger for API requests. It never receives credential values, headers or full URLs.
 *
 * @internal
 */
const LOG = LOGGER.child('fetch');

/**
 * What requests are sent through: a request context, or a function that opens one. The function is
 * called for each request, before anything is sent.
 *
 * @public
 */
export type TRequestSource = APIRequestContext | (() => Promise<APIRequestContext>);

/**
 * The part of the global `fetch` signature that {@link createPlaywrightFetch} implements, plus the
 * id of the operation that a request is for.
 *
 * @public
 */
export type TPlaywrightFetch = (
    input: Request | string | URL,
    init?: RequestInit,
    operationId?: string,
) => Promise<Response>;

/**
 * What {@link createPlaywrightFetch} needs to know about an API.
 *
 * @public
 */
export interface IPlaywrightFetchOptions {
    /** One credential supplier per security scheme name. */
    readonly auth: Readonly<Record<string, TCredential>>;
    /** The operations, by id. */
    readonly operations: Readonly<
        Record<string, Pick<IOperationMeta, 'method' | 'path' | 'security'>>
    >;
    /** How each scheme sends its credential, from the OpenAPI document. */
    readonly securitySchemes?: Readonly<Record<string, TSecurityScheme>> | undefined;
    /** The API's base URL. Credentials only go to its origin. */
    readonly baseUrl?: string | undefined;
    /**
     * What credential suppliers are called with.
     *
     * @defaultValue `{ identity: undefined, forceRefresh: false }`.
     */
    readonly credentialContext?: ICredentialContext | undefined;
    /**
     * Whether a `401` from the API's own origin, for a request that sent credentials, is retried
     * once with `forceRefresh: true`, so that an expired or revoked token is replaced. Retrying
     * is safe because the request body is buffered. On the retry, the identity's `token()` and
     * `header()` receive the refused value as `rejected`, so a token that another request has
     * already renewed is reused rather than renewed again. The retry is skipped when the renewed
     * credentials are the same as the first ones.
     *
     * @defaultValue `true`.
     */
    readonly retryOnUnauthorized?: boolean | undefined;
    /**
     * Is told about each request, for clean-up.
     *
     * @internal
     */
    readonly observer?: TCallObserver | undefined;
    /**
     * Whether the request context holds the saved login of whoever calls. Requests are then sent with
     * its cookies when there is no credential for what the operation lists.
     *
     * @internal
     */
    readonly hasSavedLogin?: boolean | undefined;
    /**
     * The media type to ask for, when the answer is to be read while it arrives. Requests then do not
     * go through Playwright, which waits for the end of an answer.
     *
     * @internal
     */
    readonly streamType?: string | undefined;
}

/**
 * The credential context when {@link IPlaywrightFetchOptions.credentialContext} is unset.
 *
 * @internal
 */
const NO_IDENTITY: ICredentialContext = { identity: undefined, forceRefresh: false };

/** The parts of an operation that decide its credentials and how errors name it. */
type TSentOperation = IPlaywrightFetchOptions['operations'][string];

/**
 * Builds the `Request` for a fetch, without quoting it when it is invalid.
 *
 * @param input - The URL or request.
 * @param init - The request's options.
 * @returns The request.
 * @throws A `TypeError` that has none of the URL or header values, which the platform's own
 *   error would quote.
 */
function buildRequest(input: Request | string | URL, init: RequestInit | undefined): Request {
    try {
        return input instanceof Request
            ? new Request(input, init)
            : new Request(String(input), init);
    } catch {
        throw new TypeError(
            'The request could not be built. Check its URL, method, body and header values.',
        );
    }
}

/**
 * Looks up the operation that a request is for.
 *
 * @param operations - The operations of the API.
 * @param operationId - The id the caller gave, if any.
 * @param method - The request's method, which must be the operation's.
 * @returns The operation, or `undefined`.
 */
function operationOf(
    operations: IPlaywrightFetchOptions['operations'],
    operationId: string | undefined,
    method: string,
): TSentOperation | undefined {
    const operation =
        operationId !== undefined && Object.hasOwn(operations, operationId)
            ? operations[operationId]
            : undefined;
    return operation?.method === method ? operation : undefined;
}

/**
 * Refuses a request whose path is no longer its operation's, such as when a path parameter of
 * `..` removed a segment.
 *
 * @param matched - The operation the request is for, if any.
 * @param operationId - The id the caller gave.
 * @param url - The request's parsed URL.
 * @param base - The API's base URL.
 * @throws An `Error` that names the operation and template, never the path.
 */
function requireTemplatePath(
    matched: TSentOperation | undefined,
    operationId: string | undefined,
    url: URL,
    base: URL,
): void {
    if (matched === undefined || followsTemplate(url.pathname, base.pathname, matched.path)) {
        return;
    }
    throw new Error(
        `${String(operationId)} was not sent: a path parameter changed the path of ${matched.method} ${matched.path}. Pass a non-empty value other than "." or "..".`,
    );
}

/**
 * Describes a request in a way that is safe to show in errors.
 *
 * @param method - The request's method.
 * @param matched - The operation the request is for, if any.
 * @param url - The request's URL, of which only the origin is shown.
 * @returns The method, path template and origin.
 */
function requestLabel(method: string, matched: TSentOperation | undefined, url: URL): string {
    return `${method} ${matched?.path ?? 'request'} at ${url.origin}`;
}

/**
 * Describes which operation a request is sent as, for the debug log.
 *
 * @param method - The request's method.
 * @param operationId - The id the caller gave, if any.
 * @param matched - The operation the request is for, if any.
 * @returns The log line, with the path template and never the real path.
 */
function describeMatch(
    method: string,
    operationId: string | undefined,
    matched: TSentOperation | undefined,
): string {
    const id = matched === undefined ? 'none' : (operationId ?? 'none');
    return `${method} ${matched?.path ?? 'request'} operation=${id} security=${JSON.stringify(matched?.security ?? [])}`;
}

/**
 * Decides whether a `401` from the first attempt is worth one retry with renewed credentials.
 *
 * @param first - The first attempt.
 * @param resolved - The credentials the first attempt sent.
 * @param options - The API's options.
 * @returns Whether to renew the credentials and try again.
 */
function shouldRetry(
    first: IAttemptResult,
    resolved: readonly IResolvedCredential[],
    options: IPlaywrightFetchOptions,
): boolean {
    return (
        first.response.status === 401 &&
        first.own &&
        resolved.length > 0 &&
        options.retryOnUnauthorized !== false
    );
}

/**
 * Compares two credential lists by value.
 *
 * @param renewed - The renewed credentials.
 * @param previous - The credentials of the first attempt.
 * @returns Whether every credential is the same, so that a retry would only fail again.
 */
function sameCredentials(
    renewed: readonly IResolvedCredential[],
    previous: readonly IResolvedCredential[],
): boolean {
    return (
        renewed.length === previous.length &&
        renewed.every((item, index) => item.credential === previous[index]?.credential)
    );
}

/**
 * Asks for a stream, unless the caller asks for something themselves.
 *
 * @param given - The headers of the request.
 * @param streamType - The media type of the stream, if the call opens one.
 * @returns A copy of the headers, to add the credentials to.
 */
function accepting(given: Headers, streamType: string | undefined): Headers {
    const headers = new Headers(given);
    if (streamType !== undefined && !headers.has('accept')) {
        headers.set('accept', streamType);
    }
    return headers;
}

/**
 * Creates a `fetch` that sends requests through Playwright.
 *
 * @remarks
 * Requests then appear in traces, and share cookies when `request` is `page.request`. Credentials
 * are applied only for the schemes that the operation lists, named by the third argument of the
 * returned function: API keys (header, query or cookie), HTTP bearer and basic, and OAuth 2 or
 * OpenID Connect as a bearer token. For basic, the credential is `"user:password"`. Requests
 * without a known operation id, with another method than the operation's, or that go to another
 * origin than the base URL, get no credentials. When an operation allows alternatives, the first
 * group whose credentials are all non-empty is used; an anonymous group needs none. A header that
 * the caller sets, such as `Authorization`, is sent as it is instead of the scheme's credential.
 *
 * A redirect that leaves the origin loses sensitive headers, query parameters named after the
 * API's query keys and credentials in the URL. It is sent through a temporary context, so that the
 * given context's headers, cookies and HTTP credentials stay behind. Only a hop back to the first
 * request's origin uses the given context again. To forward credentials on purpose, use
 * `redirect: 'manual'` and send the next request yourself.
 *
 * A request for a known operation, to the base URL's origin, must still have that operation's
 * path under the base URL. Otherwise it is refused before any credential is asked for or anything
 * is sent. So a path parameter cannot be `"."`, `".."` or an empty string, which would each send
 * the request to another path, while `"../admin"`, `"a/b"` or `"v1.2"` stay one encoded segment.
 *
 * Errors never quote a URL, a header or Playwright's message, only the method, path template,
 * origin and a known reason.
 *
 * @example
 * ```ts
 * const fetch = createPlaywrightFetch(page.request, { auth, operations, securitySchemes, baseUrl });
 * await fetch(`${baseUrl}/users/1`, undefined, 'getUserById');
 * ```
 *
 * @param request - Usually `page.request` or the `request` fixture, or a function that opens one.
 * @param options - The API's credentials and operations.
 * @returns A function like the global `fetch`, with the operation id as an extra argument.
 * @throws An `Error`, when called, if a listed scheme has no credential or no supported
 *   description, or if a credential is empty or cannot be sent. The message names the scheme,
 *   never its value. Also an `Error` when the path is no longer the operation's, or when no
 *   response is received.
 *
 * @public
 */
export function createPlaywrightFetch(
    request: TRequestSource,
    options: IPlaywrightFetchOptions,
): TPlaywrightFetch {
    const base = new URL(options.baseUrl ?? 'http://localhost');

    return async (input: Request | string | URL, init?: RequestInit, operationId?: string) => {
        const outgoing = buildRequest(input, init);
        const { signal } = outgoing;
        signal.throwIfAborted();
        const url = new URL(outgoing.url);
        const method = outgoing.method;
        // Credentials never go to another origin, such as a redirect target or a stray URL.
        const matched =
            url.origin === base.origin
                ? operationOf(options.operations, operationId, method)
                : undefined;
        const groups = withoutGiven(
            matched?.security ?? [],
            options.securitySchemes,
            outgoing.headers,
        );
        requireTemplatePath(matched, operationId, url, base);
        LOG.debug(describeMatch(method, operationId, matched));

        const context = options.credentialContext ?? NO_IDENTITY;
        const handedOut: THandedOut = new Map();
        const resolved =
            groups.length > 0
                ? await resolveGroup(groups, options, {
                      ...context,
                      identity: recording(context.identity, handedOut),
                  })
                : [];
        signal.throwIfAborted();

        const buffered =
            outgoing.body === null ? undefined : Buffer.from(await outgoing.arrayBuffer());
        signal.throwIfAborted();

        const headers = accepting(outgoing.headers, options.streamType);
        const isStream = options.streamType !== undefined;
        const { sensitiveHeaders, queryKeys } = sensitiveNames(options.securitySchemes);
        const prepared = {
            request: typeof request === 'function' ? await request() : request,
            base,
            url,
            method,
            outgoing,
            headers,
            buffered,
            label: requestLabel(method, matched, url),
            sensitiveHeaders,
            queryKeys,
            isStream,
        };

        return observed(
            options.observer?.(method, url),
            async (onAnswer) => {
                const attemptContext: IAttemptContext = { ...prepared, onAnswer };
                const first = await attempt(attemptContext, resolved);
                if (!shouldRetry(first, resolved, options)) {
                    return first.response;
                }
                // The first attempt's native response is already disposed. Identity values that the
                // first attempt sent are renewed only if still current, so concurrent 401s renew once.
                // Credentials that renew to the same values would only fail again.
                signal.throwIfAborted();
                const renewed = await resolveGroup(groups, options, {
                    identity: rejecting(context.identity, handedOut),
                    forceRefresh: true,
                });
                signal.throwIfAborted();
                if (sameCredentials(renewed, resolved)) {
                    return first.response;
                }
                if (isStream) {
                    await first.response.body?.cancel();
                }
                return (await attempt(attemptContext, renewed)).response;
            },
            isStream,
        );
    };
}
