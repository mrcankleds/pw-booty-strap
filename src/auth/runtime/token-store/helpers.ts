// Constants and pure helpers of the token store: the file format version, default timings,
// token validation and fingerprint resolution.

import { isRecord, isUnknownArray } from '../../internal/shared.ts';
import { isTotp } from '../../providers/totp.ts';
import type { IToken } from '../../types.ts';

/**
 * The version of the on-disk token file format.
 *
 * @internal
 */
export const FILE_VERSION = 1;

/**
 * The default age at which a lock file is considered abandoned.
 *
 * @internal
 */
export const DEFAULT_LOCK_STALE_AFTER = 30_000;

/**
 * The default time to wait for a lock.
 *
 * @internal
 */
export const DEFAULT_LOCK_TIMEOUT = 60_000;

/**
 * The default time a provider has to acquire or refresh a token, in milliseconds.
 *
 * @internal
 */
export const DEFAULT_RENEW_TIMEOUT = 30_000;

/**
 * Checks that a value is a well-formed token.
 *
 * @param value - The parsed value.
 * @returns `true` when it has the {@link IToken} fields.
 *
 * @internal
 */
export function isToken(value: unknown): value is IToken {
    if (!isRecord(value)) {
        return false;
    }
    const optionalText = ['refreshToken', 'idToken', 'scope'];
    return (
        typeof value['accessToken'] === 'string' &&
        typeof value['tokenType'] === 'string' &&
        (value['expiresAt'] === undefined || typeof value['expiresAt'] === 'number') &&
        optionalText.every((key) => value[key] === undefined || typeof value[key] === 'string')
    );
}

/**
 * The predicate when no cached token is refused.
 *
 * @returns Always `false`.
 *
 * @internal
 */
export function nothingRejected(): boolean {
    return false;
}

/**
 * Resolves the secret getters in a fingerprint, at any depth, so that their values are hashed.
 *
 * @remarks
 * Getters inside arrays and objects (such as a `loginRequest` body) count too; otherwise
 * rotating such a secret, or pointing it at another user, would reuse the old cached token.
 *
 * @param value - A fingerprint item.
 * @returns The item with every function replaced by what it returns.
 *
 * @internal
 */
export async function resolveFingerprint(value: unknown): Promise<unknown> {
    if (isTotp(value)) {
        // Its codes change all the time, but the user does not.
        return resolveFingerprint(value.secret);
    }
    if (typeof value === 'function') {
        const result: unknown = await Reflect.apply(value, undefined, []);
        return resolveFingerprint(result);
    }
    if (isUnknownArray(value)) {
        return Promise.all(value.map(async (item) => resolveFingerprint(item)));
    }
    if (isRecord(value)) {
        const entries = await Promise.all(
            Object.entries(value).map(async ([key, item]) => [key, await resolveFingerprint(item)]),
        );
        return Object.fromEntries(entries);
    }
    return value;
}
