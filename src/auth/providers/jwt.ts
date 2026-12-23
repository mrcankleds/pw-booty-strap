// JWT helpers: reading the expiry from a token and minting signed tokens with `node:crypto`.

import {
    constants,
    createHmac,
    createPrivateKey,
    randomUUID,
    sign,
    type KeyObject,
} from 'node:crypto';
import { DEFAULT_TOKEN_TYPE, isRecord, makeToken, resolveSecret } from '../internal/shared.ts';
import type { IToken, ITokenProvider, TSecret } from '../types.ts';

/**
 * The signing algorithms that {@link jwt} supports.
 */
export type TJwtAlgorithm = 'HS256' | 'RS256' | 'ES256' | 'PS256' | 'EdDSA';

/**
 * Options for {@link jwt} and {@link signJwt}.
 */
export interface IJwtOptions {
    /** The signing algorithm. */
    readonly algorithm: TJwtAlgorithm;
    /** The shared secret for `HS256`, or a PEM private key for the other algorithms. */
    readonly key: TSecret;
    /** Extra claims. `iat` and `exp` are added unless given here. */
    readonly claims?: Readonly<Record<string, unknown>>;
    /**
     * The lifetime in milliseconds, such as `60_000` for a minute. A JWT counts whole seconds, so
     * it is rounded up.
     */
    readonly maxAge: number;
    /** An optional `kid` header. */
    readonly keyId?: string;
}

/**
 * A provider that mints a JWT locally.
 */
export interface IJwtProvider extends ITokenProvider {
    /**
     * Signs a fresh JWT.
     *
     * @returns The compact serialisation.
     */
    sign: () => Promise<string>;
}

/**
 * Encodes a value as base64url.
 *
 * @param value - Text or bytes.
 * @returns The base64url string.
 */
function base64Url(value: string | Uint8Array): string {
    return Buffer.from(value).toString('base64url');
}

/**
 * Reads the `exp` claim of a JWT without verifying it.
 *
 * @remarks
 * This only decodes. It never checks the signature, so do not use it to trust a token.
 *
 * @param token - A compact JWT.
 * @returns The expiry in epoch milliseconds, or `undefined` when the token is not a JWT or has no
 * numeric `exp`.
 *
 * @internal
 */
export function decodeJwtExpiry(token: string): number | undefined {
    const parts = token.split('.');
    if (parts.length !== 3) {
        return undefined;
    }
    try {
        const payload: unknown = JSON.parse(
            Buffer.from(parts[1] ?? '', 'base64url').toString('utf8'),
        );
        if (!isRecord(payload)) {
            return undefined;
        }
        const exp = payload['exp'];
        return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : undefined;
    } catch {
        return undefined;
    }
}

/** The private key types that each asymmetric algorithm accepts. */
const KEY_TYPES: Readonly<Record<Exclude<TJwtAlgorithm, 'HS256'>, readonly string[]>> = {
    RS256: ['rsa'],
    PS256: ['rsa', 'rsa-pss'],
    ES256: ['ec'],
    EdDSA: ['ed25519', 'ed448'],
};

/**
 * Parses a PEM private key and checks that it suits the algorithm, so that a key of the wrong
 * type (or a public key) fails clearly instead of producing a token that no server accepts.
 *
 * @param algorithm - An asymmetric algorithm.
 * @param pem - The PEM text.
 * @returns The key.
 * @throws Error when the key cannot be parsed or does not match. The message never contains it.
 */
function privateKeyFor(algorithm: Exclude<TJwtAlgorithm, 'HS256'>, pem: string): KeyObject {
    let key: KeyObject;
    try {
        key = createPrivateKey(pem);
    } catch {
        throw new Error(`The JWT signing key for ${algorithm} is not a PEM private key.`);
    }
    const type = key.asymmetricKeyType ?? 'unknown';
    const curve = key.asymmetricKeyDetails?.namedCurve;
    if (!KEY_TYPES[algorithm].includes(type) || (algorithm === 'ES256' && curve !== 'prime256v1')) {
        throw new Error(`The JWT signing key does not suit ${algorithm} (it is a ${type} key).`);
    }
    return key;
}

/**
 * Computes the raw signature for a JWT signing input.
 *
 * @remarks
 * Only the listed algorithms are accepted, so an unsigned (`alg: none`) token can never be made.
 *
 * @param algorithm - The algorithm.
 * @param data - The signing input.
 * @param key - The secret or PEM key.
 * @returns The signature bytes, in JOSE format for `ES256` (`r || s`).
 * @throws Error for an unknown algorithm, or a key that does not suit the algorithm.
 */
function signature(algorithm: TJwtAlgorithm, data: string, key: string): Buffer {
    const bytes = Buffer.from(data);
    switch (algorithm) {
        case 'HS256':
            if (key.includes('-----BEGIN')) {
                throw new Error('HS256 needs a shared secret, not a PEM key.');
            }
            return createHmac('sha256', key).update(bytes).digest();
        case 'RS256':
            return sign('sha256', bytes, privateKeyFor(algorithm, key));
        case 'ES256':
            return sign('sha256', bytes, {
                key: privateKeyFor(algorithm, key),
                dsaEncoding: 'ieee-p1363',
            });
        case 'PS256':
            return sign('sha256', bytes, {
                key: privateKeyFor(algorithm, key),
                padding: constants.RSA_PKCS1_PSS_PADDING,
                saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
            });
        case 'EdDSA':
            return sign(null, bytes, privateKeyFor(algorithm, key));
        default:
            throw new Error(`Unsupported JWT algorithm ${JSON.stringify(String(algorithm))}.`);
    }
}

/**
 * Mints a signed JWT.
 *
 * @example
 * ```ts
 * import { env, signJwt } from 'pw-booty-strap/auth';
 *
 * const token = await signJwt({ algorithm: 'HS256', key: env('JWT_SECRET'), maxAge: 60_000 });
 * ```
 *
 * @param options - The algorithm, key, claims and lifetime.
 * @param now - The current time in epoch milliseconds. Defaults to `Date.now()`.
 * @returns The compact JWT.
 * @throws Error when the key is missing.
 */
export async function signJwt(options: IJwtOptions, now: number = Date.now()): Promise<string> {
    const key = await resolveSecret(options.key, 'JWT signing key');
    const issuedAt = Math.floor(now / 1000);
    const header = {
        alg: options.algorithm,
        typ: 'JWT',
        ...(options.keyId === undefined ? {} : { kid: options.keyId }),
    };
    const claims = {
        iat: issuedAt,
        exp: issuedAt + Math.ceil(options.maxAge / 1000),
        ...options.claims,
    };
    const input = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`;
    return `${input}.${base64Url(signature(options.algorithm, input, key))}`;
}

/**
 * Creates a provider that mints JWTs locally, for environments that share a signing key.
 *
 * @remarks
 * Minting is cheap, so the token is not persisted. It can also be passed as the `assertion` of
 * `oauth2.jwtBearer`.
 *
 * @example
 * ```ts
 * import { defineIdentities, env, jwt } from 'pw-booty-strap/auth';
 *
 * export const IDENTITIES = defineIdentities({
 *     admin: {
 *         token: jwt({
 *             algorithm: 'HS256',
 *             key: env('JWT_SECRET'),
 *             claims: { sub: 'admin' },
 *             maxAge: 300_000,
 *         }),
 *     },
 * });
 * ```
 *
 * @param options - The algorithm, key, claims and lifetime.
 * @returns A token provider with an extra `sign()` method.
 */
export function jwt(options: IJwtOptions): IJwtProvider {
    const mint = async (now: () => number = Date.now): Promise<string> => signJwt(options, now());
    return {
        kind: 'jwt',
        fingerprint: [
            options.algorithm,
            options.maxAge,
            options.keyId,
            options.claims,
            options.key,
        ],
        persist: false,
        sign: async () => mint(),
        async acquire(context): Promise<IToken> {
            const accessToken = await mint(context.now);
            return makeToken({
                accessToken,
                tokenType: DEFAULT_TOKEN_TYPE,
                expiresAt: decodeJwtExpiry(accessToken),
            });
        },
    };
}

/**
 * Creates a unique token identifier for a `jti` claim.
 *
 * @returns A random UUID.
 *
 * @internal
 */
export function newJwtId(): string {
    return randomUUID();
}
