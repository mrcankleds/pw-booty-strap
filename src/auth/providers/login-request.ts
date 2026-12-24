// A provider for custom login endpoints.

import { issueToken } from './token.ts';
import {
    fetchWithoutRedirects,
    isRecord,
    isUnknownArray,
    resolveSecret,
    warnIfInsecure,
} from '../internal/shared.ts';
import type { IToken, ITokenLifetimeOptions, ITokenProvider, TSecret } from '../types.ts';

/** The lifetime, in milliseconds, of a token that does not say when it expires. */
const DEFAULT_MAX_AGE = 3_600_000;

/**
 * How to find the token in the login response.
 */
export type TLoginExtract =
    | {
          /** A dotted path into the JSON body, such as `data.token`. */
          readonly json: string;
      }
    | {
          /** The name of the response header. */
          readonly header: string;
      }
    | {
          /** The name of a `Set-Cookie` cookie. */
          readonly cookie: string;
      }
    | ((response: Response) => string | Promise<string>);

/**
 * Options for {@link loginRequest}.
 *
 * @remarks
 * The inherited `tokenType` defaults to `Bearer`. The inherited `maxAge` is the token's lifetime in
 * milliseconds, used when the token has no JWT `exp` claim. It defaults to one hour, because the
 * token is saved for later runs and nothing else says when it stops working.
 */
export interface ILoginRequestOptions extends ITokenLifetimeOptions {
    /** The login URL, or a getter for it such as `env('LOGIN_URL')`. */
    readonly url: TSecret;
    /** The HTTP method. Defaults to `POST`. */
    readonly method?: string;
    /** Extra request headers. */
    readonly headers?: Readonly<Record<string, string>>;
    /** The JSON body. Each value may be a secret getter. Not for `GET` or `HEAD`. */
    readonly body?: Readonly<Record<string, TSecret>>;
    /** Where the token is in the response. */
    readonly extract: TLoginExtract;
}

/**
 * Reads a dotted path such as `data.token` from parsed JSON.
 *
 * @param value - The parsed JSON.
 * @param path - The dotted path. A number indexes an array, as in `data.0.token`.
 * @returns The string at that path, or `undefined`.
 */
function pickPath(value: unknown, path: string): string | undefined {
    let current = value;
    for (const key of path.split('.')) {
        if (isUnknownArray(current)) {
            current = current[Number(key)];
        } else if (isRecord(current)) {
            current = current[key];
        } else {
            return undefined;
        }
    }
    return typeof current === 'string' ? current : undefined;
}

/**
 * Finds a cookie value in a response's `Set-Cookie` headers.
 *
 * @param response - The response.
 * @param name - The cookie name.
 * @returns The value, or `undefined`.
 */
function pickCookie(response: Response, name: string): string | undefined {
    for (const line of response.headers.getSetCookie()) {
        const pair = line.split(';')[0] ?? '';
        const index = pair.indexOf('=');
        if (index > 0 && pair.slice(0, index).trim() === name) {
            return pair.slice(index + 1).trim();
        }
    }
    return undefined;
}

/**
 * Pulls the token out of a successful login response.
 *
 * @param response - The response.
 * @param extract - Where to look.
 * @returns The token text, or `undefined` when it is missing.
 */
async function extractToken(
    response: Response,
    extract: TLoginExtract,
): Promise<string | undefined> {
    if (typeof extract === 'function') {
        return extract(response);
    }
    if ('json' in extract) {
        try {
            const payload: unknown = await response.json();
            return pickPath(payload, extract.json);
        } catch {
            // A body that is not JSON holds no token.
            return undefined;
        }
    }
    if ('header' in extract) {
        return response.headers.get(extract.header)?.replace(/^bearer\s+/iu, '') ?? undefined;
    }
    return pickCookie(response, extract.cookie);
}

/**
 * Resolves every secret in a login body.
 *
 * @param options - The login request, whose body fields may be secrets.
 * @returns The body with every value resolved to a string.
 * @throws An `Error` if the method is one that cannot carry a body.
 */
async function resolveBody(options: ILoginRequestOptions): Promise<Record<string, string>> {
    const { body, method = 'POST' } = options;
    if (body !== undefined && /^(?:GET|HEAD)$/iu.test(method)) {
        throw new Error(
            `loginRequest cannot send a \`body\` with ${method}. Remove \`method\` to send a POST, or remove \`body\`.`,
        );
    }
    const resolved: Record<string, string> = {};
    for (const [key, value] of Object.entries(body ?? {})) {
        resolved[key] = await resolveSecret(value, `login body ${key}`);
    }
    return resolved;
}

/**
 * Logs in against a custom endpoint and extracts the token from the response.
 *
 * @remarks
 * Errors carry only the status, never the body. Redirects are never followed, so credentials
 * cannot be re-sent to another origin; a redirect is an error. The token is persisted so that workers share it.
 *
 * @example
 * ```ts
 * import { defineIdentities, env, loginRequest } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     admin: {
 *         token: loginRequest({
 *             url: 'https://app.example.com/api/login',
 *             body: { username: 'admin', password: env('ADMIN_PASSWORD') },
 *             extract: { json: 'data.token' },
 *         }),
 *     },
 * });
 * ```
 *
 * @param options - The request and how to extract the token.
 * @returns A persisted token provider.
 */
export function loginRequest(options: ILoginRequestOptions): ITokenProvider {
    const { extract } = options;
    return {
        kind: 'loginRequest',
        fingerprint: [
            options.url,
            options.method,
            options.headers,
            options.body === undefined ? undefined : Object.entries(options.body),
            typeof extract === 'function' ? extract.toString() : extract,
            options.tokenType,
            options.maxAge,
        ],
        persist: true,
        async acquire(context): Promise<IToken> {
            const body = await resolveBody(options);
            const url = await resolveSecret(options.url, 'loginRequest url');
            warnIfInsecure(url, context.log);
            const response = await fetchWithoutRedirects(
                context.fetch,
                url,
                {
                    method: options.method ?? 'POST',
                    headers: {
                        ...(options.body === undefined
                            ? {}
                            : { 'content-type': 'application/json' }),
                        ...options.headers,
                    },
                    ...(options.body === undefined ? {} : { body: JSON.stringify(body) }),
                    ...(context.signal === undefined ? {} : { signal: context.signal }),
                },
                'Login endpoint',
            );
            if (!response.ok) {
                throw new Error(`Login request failed with status ${response.status}.`);
            }
            const accessToken = await extractToken(response, extract);
            if (accessToken === undefined || accessToken === '') {
                throw new Error('Login response did not contain a token.');
            }
            return issueToken({ accessToken }, { maxAge: DEFAULT_MAX_AGE, ...options }, context);
        },
    };
}
