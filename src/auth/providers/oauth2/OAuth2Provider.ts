// The OAuth 2.0 token provider behind `oauth2.*`.

import { withoutTrailingSlashes } from '../../../lib/values/index.ts';
import { newJwtId, signJwt, type TJwtAlgorithm } from '../jwt.ts';
import { issueToken } from '../token.ts';
import {
    fetchWithoutRedirects,
    isLoopbackHost,
    isRecord,
    resolveSecret,
    warnIfInsecure,
} from '../../internal/shared.ts';
import { TokenEndpointError } from './TokenEndpointError.ts';
import type {
    IToken,
    ITokenLifetimeOptions,
    ITokenProvider,
    ITokenProviderContext,
    TSecret,
} from '../../types.ts';

/**
 * How the client proves who it is to the token endpoint.
 *
 * @remarks
 * `basic` sends HTTP Basic credentials, `body` sends `client_id` and `client_secret` in the form,
 * and `private_key_jwt` sends a signed `client_assertion` (RFC 7523).
 */
export type TOAuth2ClientAuth = 'basic' | 'body' | 'private_key_jwt';

/**
 * Where the token endpoint is: given directly, or found by OIDC discovery from an issuer.
 *
 * @remarks
 * Either may be a getter such as `env('TOKEN_URL')`, which is read only when a token is needed. A
 * value from a getter is checked exactly as a literal one is.
 */
export type TOAuth2Endpoint =
    | {
          /** The token endpoint URL, or a getter for it. */
          readonly tokenUrl: TSecret;
          /** Not used when `tokenUrl` is given. */
          readonly issuer?: undefined;
      }
    | {
          /** The OIDC issuer (or a getter for it), whose discovery document names the token endpoint. */
          readonly issuer: TSecret;
          /** Not used when `issuer` is given. */
          readonly tokenUrl?: undefined;
      };

/**
 * The options that every OAuth 2.0 grant shares.
 *
 * @remarks
 * The inherited `maxAge` is a fallback lifetime in milliseconds for tokens that report no expiry.
 * The token type is not an option here: it is the `token_type` the endpoint returns.
 */
export interface IOAuth2Common extends Pick<ITokenLifetimeOptions, 'maxAge'> {
    /** The client identifier, or a getter for it such as `env('CLIENT_ID')`. */
    readonly clientId: TSecret;
    /** The client secret. Required for `basic`, optional for `body`. */
    readonly clientSecret?: TSecret;
    /** How to authenticate the client. Defaults to `basic` with a secret, otherwise `body`. */
    readonly clientAuth?: TOAuth2ClientAuth;
    /** The PEM private key for `private_key_jwt`. */
    readonly privateKey?: TSecret;
    /** The algorithm for `private_key_jwt`. Defaults to `RS256`. */
    readonly privateKeyAlgorithm?: TJwtAlgorithm;
    /** The `scope` parameter. */
    readonly scope?: string;
    /** The `audience` parameter, used by some providers. */
    readonly audience?: string;
    /** Extra form parameters. They cannot override the standard ones. */
    readonly extraParams?: Readonly<Record<string, string>>;
}

/**
 * The options of an OAuth 2.0 provider: the shared options plus an endpoint.
 */
export type TOAuth2Options = IOAuth2Common & TOAuth2Endpoint;

/**
 * A grant: its form parameters (secrets resolved lazily) and the values that identify it.
 */
export interface IOAuth2Grant {
    /** The grant-specific form parameters, including `grant_type`. */
    readonly params: Readonly<Record<string, TSecret>>;
    /** The values that go into the cache fingerprint. */
    readonly fingerprint: readonly unknown[];
}

/** The `client_assertion_type` for signed client assertions. */
const CLIENT_ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';

/**
 * Encodes a value as `application/x-www-form-urlencoded`, as RFC 6749 appendix B requires.
 *
 * @param value - The text to encode.
 * @returns The encoded text.
 */
function formEncode(value: string): string {
    return new URLSearchParams([['', value]]).toString().slice(1);
}

/**
 * Whether an error is an abort, so that it must not be retried.
 *
 * @param error - The caught value.
 * @param signal - The request's abort signal, if any.
 * @returns `true` for an `AbortError` or an aborted signal.
 */
function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
    return signal?.aborted === true || (error instanceof Error && error.name === 'AbortError');
}

/**
 * Reads a string field.
 *
 * @param record - The parsed response.
 * @param key - The field name.
 * @returns The value, or `undefined` when absent or not a string.
 */
function stringField(record: Readonly<Record<string, unknown>>, key: string): string | undefined {
    const value = record[key];
    return typeof value === 'string' ? value : undefined;
}

/**
 * Reads `expires_in`, which servers send as a number or a numeric string.
 *
 * @param record - The parsed response.
 * @returns The lifetime in seconds, or `undefined`.
 */
function expiresInField(record: Readonly<Record<string, unknown>>): number | undefined {
    const value = record['expires_in'];
    if (typeof value === 'number') {
        return value;
    }
    if (typeof value === 'string' && value.trim() !== '') {
        return Number(value);
    }
    return undefined;
}

/**
 * Parses a JSON response body, tolerating anything else.
 *
 * @param response - The response.
 * @returns The parsed value, or `undefined` when the body is not JSON.
 */
async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return undefined;
    }
}

/**
 * Refuses a discovered token endpoint that is neither https nor loopback http.
 *
 * @param endpoint - The discovered token endpoint URL.
 * @throws Error when the endpoint is not https or loopback http.
 */
function assertSecureEndpoint(endpoint: string): void {
    const parsed = URL.parse(endpoint);
    if (
        parsed?.protocol !== 'https:' &&
        !(parsed?.protocol === 'http:' && isLoopbackHost(parsed.hostname))
    ) {
        throw new Error(
            `OIDC discovery named a token_endpoint on ${parsed?.host ?? 'an invalid URL'} that is ` +
                'not https, so it is refused. Only https (or loopback http) endpoints are used.',
        );
    }
}

/**
 * Reads and checks the `token_endpoint` of an OIDC discovery document.
 *
 * @param document - The parsed discovery document.
 * @param base - The configured issuer without trailing slashes.
 * @returns The `token_endpoint`.
 * @throws Error when there is no token endpoint, the issuer does not match, or the endpoint is
 *   neither https nor loopback.
 */
function readDiscoveredEndpoint(document: unknown, base: string): string {
    const endpoint = isRecord(document) ? stringField(document, 'token_endpoint') : undefined;
    if (endpoint === undefined) {
        throw new Error('OIDC discovery has no token_endpoint.');
    }
    const found = isRecord(document) ? stringField(document, 'issuer') : undefined;
    if (found?.replace(/\/$/u, '') !== base) {
        throw new Error('OIDC discovery issuer does not match the configured issuer.');
    }
    assertSecureEndpoint(endpoint);
    return endpoint;
}

/**
 * An OAuth 2.0 token provider for one grant.
 *
 * @remarks
 * Requests are form-urlencoded per RFC 6749. Failures become {@link TokenEndpointError}, which
 * carries no secrets. Use the `oauth2` factories rather than constructing this directly.
 */
export class OAuth2Provider implements ITokenProvider {
    /** The provider kind. */
    public readonly kind: string;
    /** The values that identify this configuration for the cache. */
    public readonly fingerprint: readonly unknown[];
    /** OAuth tokens are shared through the file cache. */
    public readonly persist = true;

    /** The endpoint, client and request options. */
    readonly #options: TOAuth2Options;
    /** The grant parameters. */
    readonly #grant: IOAuth2Grant;
    /** The resolved client authentication method. */
    readonly #clientAuth: TOAuth2ClientAuth;
    /** The memoised token endpoint, once discovery has started. */
    #endpoint: Promise<string> | undefined;

    /**
     * Creates the provider.
     *
     * @param kind - The provider kind, such as `oauth2.clientCredentials`.
     * @param options - The endpoint, client and request options.
     * @param grant - The grant parameters.
     * @throws Error when the client authentication method lacks its credential.
     */
    public constructor(kind: string, options: TOAuth2Options, grant: IOAuth2Grant) {
        this.kind = kind;
        this.#options = options;
        this.#grant = grant;
        this.#clientAuth =
            options.clientAuth ?? (options.clientSecret === undefined ? 'body' : 'basic');
        if (this.#clientAuth === 'basic' && options.clientSecret === undefined) {
            throw new Error("`clientSecret` is required for clientAuth 'basic'.");
        }
        if (this.#clientAuth === 'private_key_jwt' && options.privateKey === undefined) {
            throw new Error("`privateKey` is required for clientAuth 'private_key_jwt'.");
        }
        this.fingerprint = [
            options.tokenUrl ?? options.issuer,
            options.clientId,
            this.#clientAuth,
            options.clientSecret,
            options.privateKey,
            options.privateKeyAlgorithm,
            options.scope,
            options.audience,
            options.extraParams,
            ...grant.fingerprint,
        ];
    }

    /**
     * Requests a new token with the configured grant.
     *
     * @param context - The fetch, signal and logger.
     * @returns The token.
     * @throws TokenEndpointError when the server rejects the request.
     * @throws Error when the endpoint redirects, because redirects are never followed, or when a
     *   setting read from a getter is missing, such as an unset environment variable.
     */
    public async acquire(context: ITokenProviderContext): Promise<IToken> {
        return this.#request(context, this.#grant.params);
    }

    /**
     * Refreshes a token with its refresh token, falling back to {@link OAuth2Provider.acquire}
     * when there is none or the server rejects it.
     *
     * @param token - The token to refresh.
     * @param context - The fetch, signal and logger.
     * @returns The new token.
     */
    public async refresh(token: IToken, context: ITokenProviderContext): Promise<IToken> {
        if (token.refreshToken === undefined) {
            return this.acquire(context);
        }
        try {
            const next = await this.#request(context, {
                grant_type: 'refresh_token',
                refresh_token: token.refreshToken,
            });
            return next.refreshToken === undefined
                ? { ...next, refreshToken: token.refreshToken }
                : next;
        } catch (error) {
            if (isAbort(error, context.signal)) {
                throw error;
            }
            context.log.debug(`${this.kind}: refresh failed, requesting a new token.`);
            return this.acquire(context);
        }
    }

    /**
     * Finds the token endpoint, using OIDC discovery for an issuer. The result is memoised.
     *
     * @param context - The fetch and logger.
     * @returns The token endpoint URL.
     * @throws Error when `tokenUrl` or `issuer` is a getter whose value is missing.
     */
    async #tokenEndpoint(context: ITokenProviderContext): Promise<string> {
        const { tokenUrl, issuer } = this.#options;
        if (tokenUrl !== undefined) {
            return resolveSecret(tokenUrl, `${this.kind} tokenUrl`);
        }
        this.#endpoint ??= this.#discover(context, issuer).catch((error: unknown) => {
            this.#endpoint = undefined;
            throw error;
        });
        return this.#endpoint;
    }

    /**
     * Fetches the OIDC discovery document.
     *
     * @param context - The fetch and logger.
     * @param issuer - The issuer URL, or a getter for it.
     * @returns The `token_endpoint`.
     * @throws Error when discovery fails, is redirected, has no token endpoint, or names one that
     *   is neither https nor loopback.
     */
    async #discover(context: ITokenProviderContext, issuer: TSecret): Promise<string> {
        const base = withoutTrailingSlashes(await resolveSecret(issuer, `${this.kind} issuer`));
        warnIfInsecure(base, context.log, 'OIDC discovery');
        const response = await fetchWithoutRedirects(
            context.fetch,
            `${base}/.well-known/openid-configuration`,
            {
                headers: { accept: 'application/json' },
                ...(context.signal === undefined ? {} : { signal: context.signal }),
            },
            'OIDC discovery',
        );
        if (!response.ok) {
            throw new Error(`OIDC discovery failed with status ${response.status}.`);
        }
        return readDiscoveredEndpoint(await readJson(response), base);
    }

    /**
     * Builds the form body of a token request.
     *
     * @param grantParams - The grant form parameters.
     * @returns The body with the grant, extra, scope and audience parameters.
     */
    async #buildBody(grantParams: Readonly<Record<string, TSecret>>): Promise<URLSearchParams> {
        const body = new URLSearchParams();
        for (const [key, value] of Object.entries(grantParams)) {
            body.set(key, await resolveSecret(value, `${this.kind} ${key}`));
        }
        for (const [key, value] of Object.entries(this.#options.extraParams ?? {})) {
            if (!body.has(key)) {
                body.set(key, value);
            }
        }
        if (this.#options.scope !== undefined) {
            body.set('scope', this.#options.scope);
        }
        if (this.#options.audience !== undefined) {
            body.set('audience', this.#options.audience);
        }
        return body;
    }

    /**
     * Sends one token request.
     *
     * @param context - The fetch, signal and logger.
     * @param grantParams - The grant form parameters.
     * @returns The token.
     */
    async #request(
        context: ITokenProviderContext,
        grantParams: Readonly<Record<string, TSecret>>,
    ): Promise<IToken> {
        const url = await this.#tokenEndpoint(context);
        warnIfInsecure(url, context.log);
        const body = await this.#buildBody(grantParams);
        const headers: Record<string, string> = {
            'content-type': 'application/x-www-form-urlencoded',
            accept: 'application/json',
        };
        await this.#authenticateClient(url, body, headers, context.now ?? Date.now);
        context.log.debug(`${this.kind}: requesting a token from ${URL.parse(url)?.host ?? '?'}.`);
        const response = await fetchWithoutRedirects(
            context.fetch,
            url,
            {
                method: 'POST',
                headers,
                body: body.toString(),
                ...(context.signal === undefined ? {} : { signal: context.signal }),
            },
            'Token endpoint',
        );
        const payload = await readJson(response);
        if (!response.ok) {
            const record = isRecord(payload) ? payload : {};
            throw new TokenEndpointError(response.status, stringField(record, 'error'));
        }
        return this.#toToken(payload, context.now ?? Date.now);
    }

    /**
     * Adds client authentication to a request.
     *
     * @param url - The token URL, used as the assertion audience.
     * @param body - The form body to extend.
     * @param headers - The headers to extend.
     * @param now - The clock in epoch milliseconds, for the assertion's `iat` and `exp`.
     */
    async #authenticateClient(
        url: string,
        body: URLSearchParams,
        headers: Record<string, string>,
        now: () => number,
    ): Promise<void> {
        const { clientSecret, privateKey } = this.#options;
        const clientId = await resolveSecret(this.#options.clientId, `${this.kind} clientId`);
        if (this.#clientAuth === 'basic' && clientSecret !== undefined) {
            const secret = await resolveSecret(clientSecret, `${this.kind} clientSecret`);
            const pair = `${formEncode(clientId)}:${formEncode(secret)}`;
            headers['authorization'] = `Basic ${Buffer.from(pair).toString('base64')}`;
        } else if (this.#clientAuth === 'private_key_jwt' && privateKey !== undefined) {
            const assertion = await signJwt(
                {
                    algorithm: this.#options.privateKeyAlgorithm ?? 'RS256',
                    key: privateKey,
                    maxAge: 60_000,
                    claims: { iss: clientId, sub: clientId, aud: url, jti: newJwtId() },
                },
                now(),
            );
            body.set('client_id', clientId);
            body.set('client_assertion_type', CLIENT_ASSERTION_TYPE);
            body.set('client_assertion', assertion);
        } else {
            body.set('client_id', clientId);
            if (clientSecret !== undefined) {
                body.set(
                    'client_secret',
                    await resolveSecret(clientSecret, `${this.kind} clientSecret`),
                );
            }
        }
    }

    /**
     * Converts a successful response into a token, choosing the expiry.
     *
     * @param payload - The parsed response body.
     * @param now - The clock in epoch milliseconds.
     * @returns The token.
     * @throws Error when the response has no `access_token`.
     */
    #toToken(payload: unknown, now: () => number): IToken {
        const record = isRecord(payload) ? payload : {};
        const accessToken = stringField(record, 'access_token');
        if (accessToken === undefined || accessToken === '') {
            throw new Error('Token response has no access_token.');
        }
        return issueToken(
            {
                accessToken,
                tokenType: stringField(record, 'token_type'),
                expiresIn: expiresInField(record),
                refreshToken: stringField(record, 'refresh_token'),
                idToken: stringField(record, 'id_token'),
                scope: stringField(record, 'scope'),
            },
            this.#options,
            { now },
        );
    }
}
