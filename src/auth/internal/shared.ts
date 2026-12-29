// Small helpers shared by the JWT utilities, the providers and the token store.

import { isRecord, isUnknownArray } from '../../lib/values/index.ts';
import type { IAuthLogger, IToken, TSecret } from '../types.ts';

// Re-exported so the auth modules keep one import path; the guards themselves live in `src/lib`.
export { isRecord, isUnknownArray };

/**
 * The identities directory when none is configured: a folder of its own inside Playwright's
 * `playwright/.auth`, so that other files there are left alone.
 *
 * @internal
 */
export const DEFAULT_IDENTITIES_DIRECTORY = 'playwright/.auth/pw-booty-strap';

/**
 * The token type used when neither the provider's options nor the token endpoint name one.
 *
 * @internal
 */
export const DEFAULT_TOKEN_TYPE = 'Bearer';

/**
 * Reads the error code of a Node file system error.
 *
 * @param error - The caught value.
 * @returns The code such as `EEXIST`, or `undefined`.
 *
 * @internal
 */
export function errorCode(error: unknown): string | undefined {
    return isRecord(error) && typeof error['code'] === 'string' ? error['code'] : undefined;
}

/**
 * Waits for a number of milliseconds.
 *
 * @param milliseconds - The delay.
 * @returns A promise that resolves after the delay.
 *
 * @internal
 */
export async function sleep(milliseconds: number): Promise<void> {
    return new Promise((done) => {
        setTimeout(done, milliseconds);
    });
}

/**
 * The names that identities and credentials may have. They become part of cache file names, so
 * path separators and dots are not allowed. This is the single rule for the whole module.
 *
 * @internal
 */
const SAFE_NAME = /^[A-Za-z0-9_-]+$/u;

/**
 * Checks that a name is safe to use in a file name.
 *
 * @param kind - What is named, such as `identity`, for the error message.
 * @param name - The name.
 * @throws Error when the name has characters other than letters, digits, `_` and `-`.
 *
 * @internal
 */
export function assertSafeName(kind: string, name: string): void {
    if (!SAFE_NAME.test(name)) {
        throw new Error(
            `The ${kind} name ${JSON.stringify(name)} may only contain letters, digits, "_" and "-".`,
        );
    }
}

/**
 * Reads a secret, calling it first when it is a getter.
 *
 * @param secret - A literal or a lazy getter such as the result of `env()`.
 * @param label - A non-secret name for the secret, used in the error message.
 * @returns The secret value.
 * @throws Error when the secret is undefined or empty. The message never contains a value.
 *
 * @internal
 */
export async function resolveSecret(secret: TSecret, label: string): Promise<string> {
    const value = typeof secret === 'function' ? await secret() : secret;
    if (value === undefined || value === '') {
        throw new Error(`Missing secret: ${label}.`);
    }
    return value;
}

/**
 * The fields of {@link IToken} that every token has.
 *
 * @internal
 */
type TRequiredTokenField = 'accessToken' | 'tokenType';

/**
 * The optional fields of {@link IToken}, each of which may also be explicitly `undefined`, so that
 * a provider can pass a value it may not have without a conditional spread. Derived from
 * {@link IToken}, so a field added there appears here with its documentation.
 *
 * @internal
 */
type TOptionalTokenFields = {
    readonly [K in keyof Omit<IToken, TRequiredTokenField>]?: IToken[K] | undefined;
};

/**
 * The fields of a token, where the optional ones may be explicitly `undefined`.
 *
 * @remarks
 * Each field is documented once, on {@link IToken}: the access token, its type such as `Bearer`,
 * the expiry in epoch milliseconds, a refresh token, an OpenID Connect ID token and the granted
 * scope.
 *
 * @internal
 */
export interface ITokenFields extends Pick<IToken, TRequiredTokenField>, TOptionalTokenFields {}

/**
 * Builds an {@link IToken}, leaving out every field that is `undefined`.
 *
 * @param fields - The token fields.
 * @returns The token.
 *
 * @internal
 */
export function makeToken(fields: ITokenFields): IToken {
    return {
        accessToken: fields.accessToken,
        tokenType: fields.tokenType,
        ...(fields.expiresAt === undefined ? {} : { expiresAt: fields.expiresAt }),
        ...(fields.refreshToken === undefined ? {} : { refreshToken: fields.refreshToken }),
        ...(fields.idToken === undefined ? {} : { idToken: fields.idToken }),
        ...(fields.scope === undefined ? {} : { scope: fields.scope }),
    };
}

/**
 * Whether a host name is the local machine, where plain `http:` is acceptable.
 *
 * @param host - A `URL.hostname`.
 * @returns `true` for `localhost`, `127.0.0.1` and `[::1]`.
 *
 * @internal
 */
export function isLoopbackHost(host: string): boolean {
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

/**
 * Warns when a URL would send credentials over plain `http:` to a non-loopback host.
 *
 * @param url - The URL. Only its host is logged, never the path or query.
 * @param log - Where to warn.
 * @param what - What the URL is, for the message. Defaults to `Token request`.
 *
 * @internal
 */
export function warnIfInsecure(url: string, log: IAuthLogger, what = 'Token request'): void {
    const parsed = URL.parse(url);
    if (parsed?.protocol !== 'http:' || isLoopbackHost(parsed.hostname)) {
        return;
    }
    log.warn(`${what} to ${parsed.hostname} uses plain http, so credentials are sent unencrypted.`);
}

/**
 * The network and TLS error codes that may be repeated. An error's other text can quote the URL
 * or the headers, so none of it is.
 */
const SAFE_NETWORK_CODES: ReadonlySet<string> = new Set([
    'ECONNREFUSED',
    'ConnectionRefused',
    'ECONNRESET',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ETIMEDOUT',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT',
    'UND_ERR_SOCKET',
    'CERT_HAS_EXPIRED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'ERR_TLS_CERT_ALTNAME_INVALID',
]);

/**
 * Creates the error for a request that got no response, without any of the original's text.
 *
 * @remarks
 * The original is deliberately not the `cause`, because reporters print causes.
 *
 * @param error - What `fetch` rejected with. Node puts the network code on its cause.
 * @param url - The URL, of which only the host is used.
 * @param what - What the request is, such as `Token endpoint`.
 * @returns The error to throw.
 */
function noResponseError(error: unknown, url: string, what: string): Error {
    const host = URL.parse(url)?.host ?? 'the configured host';
    const code = errorCode(error) ?? errorCode(error instanceof Error ? error.cause : undefined);
    const reason =
        code !== undefined && SAFE_NETWORK_CODES.has(code)
            ? code
            : 'check the URL, the header values and the connection';
    return new Error(`${what} at ${host} gave no response (${reason}).`);
}

/**
 * Sends a request without following redirects, so that a redirect cannot carry credentials to
 * another origin.
 *
 * @param fetcher - The `fetch` to use.
 * @param url - The URL.
 * @param init - The request options. Its `redirect` is overridden.
 * @param what - What the request is, for the error message, such as `Token endpoint`.
 * @returns The response, which is never a redirect.
 * @throws Error naming the host and status of a redirect, without the path or query, or the host
 *   and a known error code when the platform gets no response. An abort, or any other error of a
 *   custom `fetch`, is rethrown as it is.
 *
 * @internal
 */
export async function fetchWithoutRedirects(
    fetcher: typeof globalThis.fetch,
    url: string,
    init: RequestInit,
    what: string,
): Promise<Response> {
    let response: Response;
    try {
        response = await fetcher(url, { ...init, redirect: 'manual' });
    } catch (error) {
        // The platform's failures are TypeErrors or carry a code, and can quote the URL or headers.
        // An abort, or a custom fetch's own error, is neither, and stays as it is.
        if (error instanceof TypeError || errorCode(error) !== undefined) {
            throw noResponseError(error, url, what);
        }
        throw error;
    }
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        const host = URL.parse(url)?.host ?? 'the configured host';
        throw new Error(
            `${what} at ${host} answered with a redirect (status ${String(response.status)}). ` +
                'Redirects are not followed, so that credentials are not sent to another origin. ' +
                'Configure the final URL instead.',
        );
    }
    return response;
}
