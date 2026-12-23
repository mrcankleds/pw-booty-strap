// Chooses the credentials that an operation's security requirements call for, applies them to a
// request, and records what an identity handed out so that a refused token is renewed only once.
// Credential values never appear in error messages.

import type {
    ICredentialContext,
    IIdentityHandle,
    ITokenRequestOptions,
    TSecurityScheme,
} from '../../types/index.ts';
import type { IPlaywrightFetchOptions } from './playwright/index.ts';

/**
 * Applies one credential to a request.
 *
 * @param scheme - How the scheme sends its credential.
 * @param credential - The credential value.
 * @param url - The request URL, changed in place for query keys.
 * @param headers - The request headers, changed in place.
 */
function applyCredential(
    scheme: TSecurityScheme,
    credential: string,
    url: URL,
    headers: Headers,
): void {
    switch (scheme.type) {
        case 'apiKey':
            if (scheme.in === 'header') {
                headers.set(scheme.name, credential);
            } else if (scheme.in === 'query') {
                url.searchParams.set(scheme.name, credential);
            } else {
                const cookie = `${scheme.name}=${encodeURIComponent(credential)}`;
                const existing = headers.get('cookie');
                headers.set('cookie', existing === null ? cookie : `${existing}; ${cookie}`);
            }
            return;
        case 'http':
            headers.set(
                'authorization',
                scheme.scheme === 'basic'
                    ? `Basic ${Buffer.from(credential, 'utf8').toString('base64')}`
                    : `Bearer ${credential}`,
            );
            return;
        case 'oauth2':
        case 'openIdConnect':
            headers.set('authorization', `Bearer ${credential}`);
            return;
    }
}

/**
 * Leaves out the schemes whose header the caller has set, so that the caller's own value is sent.
 *
 * @param groups - The operation's alternatives.
 * @param schemes - The API's security scheme descriptions.
 * @param headers - The headers that the caller set.
 * @returns The alternatives, without what the caller has taken care of.
 */
export function withoutGiven(
    groups: readonly (readonly string[])[],
    schemes: IPlaywrightFetchOptions['securitySchemes'],
    headers: Headers,
): readonly (readonly string[])[] {
    return groups.map((group) =>
        group.filter((name) => {
            const scheme = schemes?.[name];
            if (scheme === undefined) {
                return true;
            }
            if (scheme.type !== 'apiKey') {
                return !headers.has('authorization');
            }
            return scheme.in !== 'header' || !headers.has(scheme.name);
        }),
    );
}

/**
 * Applies each credential to the request.
 *
 * @param credentials - The credentials to apply.
 * @param target - The URL, which an API key may extend.
 * @param sent - The headers, which a credential may extend.
 * @throws An `Error` naming the scheme of a credential that cannot be sent, never its value.
 */
export function applyCredentials(
    credentials: readonly IResolvedCredential[],
    target: URL,
    sent: Headers,
): void {
    for (const { name, scheme, credential } of credentials) {
        try {
            applyCredential(scheme, credential, target, sent);
        } catch {
            throw new Error(
                `The credential for security scheme "${name}" cannot be sent. Check it for line breaks and other invalid characters.`,
            );
        }
    }
}

/** What an identity handed out during the first attempt, by `<method>:<credential>`. */
export type THandedOut = Map<string, string>;

/**
 * Wraps an identity so that every token and header value it hands out is recorded, for a later
 * compare-and-refresh.
 *
 * @param identity - The identity, or `undefined` for none.
 * @param handedOut - Where the values are recorded.
 * @returns The recording handle, or `undefined`.
 */
export function recording(
    identity: IIdentityHandle | undefined,
    handedOut: THandedOut,
): IIdentityHandle | undefined {
    if (identity === undefined) {
        return undefined;
    }
    return {
        name: identity.name,
        token: async (credential = 'default', options) => {
            const value = await identity.token(credential, options);
            handedOut.set(`token:${credential}`, value);
            return value;
        },
        header: async (credential = 'default', options) => {
            const value = await identity.header(credential, options);
            handedOut.set(`header:${credential}`, value);
            return value;
        },
        invalidate: async (credential) => identity.invalidate(credential),
        hasToken: (credential) => identity.hasToken(credential),
    };
}

/**
 * Wraps an identity for the retry after a `401`: each value that the first attempt sent is
 * passed back as `rejected`, so the identity renews it only if no other request has already
 * done so (compare-and-refresh), instead of every refused request renewing the token again.
 *
 * @param identity - The identity, or `undefined` for none.
 * @param handedOut - What the first attempt recorded.
 * @returns The handle for the retry, or `undefined`.
 */
export function rejecting(
    identity: IIdentityHandle | undefined,
    handedOut: THandedOut,
): IIdentityHandle | undefined {
    if (identity === undefined) {
        return undefined;
    }
    /**
     * Adds the refused value to the caller's options, unless the caller named one itself.
     *
     * @param key - `<method>:<credential>`.
     * @param options - The caller's options.
     * @returns The options to pass on.
     */
    const withRejected = (key: string, options?: ITokenRequestOptions): ITokenRequestOptions => ({
        ...options,
        rejected: options?.rejected ?? handedOut.get(key),
    });
    return {
        name: identity.name,
        token: async (credential = 'default', options) =>
            identity.token(credential, withRejected(`token:${credential}`, options)),
        header: async (credential = 'default', options) =>
            identity.header(credential, withRejected(`header:${credential}`, options)),
        invalidate: async (credential) => identity.invalidate(credential),
        hasToken: (credential) => identity.hasToken(credential),
    };
}

/** A scheme with the credential that its supplier returned. */
export interface IResolvedCredential {
    /** The scheme's name, for errors. */
    readonly name: string;
    /** How the scheme sends its credential. */
    readonly scheme: TSecurityScheme;
    /** The non-empty credential value. */
    readonly credential: string;
}

/**
 * Tells whether a supplier returned nothing to send.
 *
 * @remarks
 * Tests run without a type check, so an unset environment variable arrives as `undefined`, which
 * would be sent as that word.
 *
 * @param credential - What the supplier returned.
 * @returns `true` for an empty string, and for anything that is not a string.
 */
function isEmptyCredential(credential: unknown): boolean {
    return typeof credential !== 'string' || credential === '';
}

/**
 * Gets the credential for one security scheme.
 *
 * @param name - The scheme.
 * @param options - The API's credentials and scheme descriptions.
 * @param context - What the supplier is called with.
 * @returns The credential, or what is wrong with it.
 */
async function resolveScheme(
    name: string,
    options: IPlaywrightFetchOptions,
    context: ICredentialContext,
): Promise<IResolvedCredential | string> {
    const supplier = options.auth[name];
    const scheme = options.securitySchemes?.[name];
    if (supplier === undefined || scheme === undefined) {
        return `The security scheme "${name}" has no ${supplier === undefined ? 'credential in `auth`' : 'supported description'}.`;
    }
    const credential = await supplier(context);
    return isEmptyCredential(credential)
        ? `The credential for security scheme "${name}" is empty.`
        : { name, scheme, credential };
}

/**
 * Picks the first requirement group whose every scheme has a non-empty credential.
 *
 * @param groups - The operation's alternatives; an empty group is satisfied by anonymity.
 * @param options - The API's credentials and scheme descriptions.
 * @param context - What each supplier is called with.
 * @returns The credentials of the chosen group, or none when a saved login takes their place.
 * @throws An `Error` naming the schemes of the first group that were missing or empty. It never
 *   contains a credential value.
 */
export async function resolveGroup(
    groups: readonly (readonly string[])[],
    options: IPlaywrightFetchOptions,
    context: ICredentialContext,
): Promise<IResolvedCredential[]> {
    let failure = '';
    for (const group of groups) {
        const resolved: IResolvedCredential[] = [];
        let problem = '';
        for (const name of group) {
            const credential = await resolveScheme(name, options, context);
            if (typeof credential === 'string') {
                problem = credential;
                break;
            }
            resolved.push(credential);
        }
        if (problem === '') {
            return resolved;
        }
        failure = failure === '' ? problem : failure;
    }
    if (options.hasSavedLogin === true) {
        return [];
    }
    throw new Error(failure);
}

/**
 * Finds what a redirect to another origin must lose, whoever supplied it.
 *
 * @param schemes - The API's security scheme descriptions.
 * @returns The lowercase header names and query keys that carry credentials.
 */
export function sensitiveNames(schemes: IPlaywrightFetchOptions['securitySchemes']): {
    readonly sensitiveHeaders: ReadonlySet<string>;
    readonly queryKeys: ReadonlySet<string>;
} {
    const sensitiveHeaders = new Set(['authorization', 'proxy-authorization', 'cookie']);
    const queryKeys = new Set<string>();
    for (const scheme of Object.values(schemes ?? {})) {
        if (scheme.type === 'apiKey' && scheme.in === 'header') {
            sensitiveHeaders.add(scheme.name.toLowerCase());
        } else if (scheme.type === 'apiKey' && scheme.in === 'query') {
            queryKeys.add(scheme.name.toLowerCase());
        }
    }
    return { sensitiveHeaders, queryKeys };
}
