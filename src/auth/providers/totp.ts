// `totp`: the codes of an authenticator app (RFC 6238).

import { createHmac } from 'node:crypto';
import { resolveSecret } from '../internal/shared.ts';
import type { TSecret } from '../types.ts';

/** The alphabet of Base32, in which sites show the secret. */
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** A whole secret in that alphabet, without the padding that may follow it. */
const BASE32_ONLY = /^([A-Z2-7]+)=*$/u;

/**
 * Options for {@link totp}. Almost every site uses the defaults.
 *
 * @public
 */
export interface ITotpOptions {
    /**
     * How many digits a code has.
     *
     * @defaultValue `6`
     */
    readonly digits?: 6 | 7 | 8;
    /**
     * How long a code lasts, in seconds.
     *
     * @defaultValue `30`
     */
    readonly period?: number;
    /**
     * The hash that makes the codes.
     *
     * @defaultValue `'SHA1'`
     */
    readonly algorithm?: 'SHA1' | 'SHA256' | 'SHA512';
}

/**
 * Makes the code of this moment, as an authenticator app does.
 *
 * @public
 */
export interface ITotp {
    /** Makes the code of this moment. */
    (): Promise<string>;
    /** The secret that the codes are made from. A saved login or token belongs to it. */
    readonly secret: TSecret;
}

/**
 * Decodes a Base32 secret.
 *
 * @param text - The secret as a site shows it. Spaces, hyphens, padding and case do not matter.
 * @returns The bytes.
 * @throws Error when it is not Base32. The message does not repeat it.
 */
function decodeBase32(text: string): Buffer {
    const letters = BASE32_ONLY.exec(text.toUpperCase().replace(/[\s-]/gu, ''))?.[1];
    if (letters === undefined) {
        throw new Error(
            'The secret of totp() is not Base32 (the letters A to Z and the digits 2 to 7). ' +
                'Use the key that the site shows beside its QR code, not a code from the app.',
        );
    }
    const bits = letters.replace(/./gu, (letter) =>
        BASE32.indexOf(letter).toString(2).padStart(5, '0'),
    );
    return Buffer.from((bits.match(/.{8}/gu) ?? []).map((byte) => Number.parseInt(byte, 2)));
}

/**
 * Makes the codes of an authenticator app, for sites that ask for one after the password.
 *
 * @remarks
 * Give it to `uiLogin` as an input. The login receives a function rather than a text, so that the
 * code is made when it is typed. It also works wherever a secret is read, such as the `body` of
 * `loginRequest`.
 *
 * Most sites accept a code once. Give people who sign in at the same time an account each.
 *
 * @example
 * ```ts
 * admin: {
 *     storageState: uiLogin(
 *         { password: env('ADMIN_PASSWORD'), code: totp(env('ADMIN_2FA_SECRET')) },
 *         async ({ page, password, code }) => {
 *             await page.goto('/login');
 *             await page.getByLabel('Password').fill(password);
 *             await page.getByRole('button', { name: 'Sign in' }).click();
 *             await page.getByLabel('Code').fill(await code());
 *             await page.waitForURL('**\/account');
 *         },
 *     ),
 * },
 * ```
 *
 * @param secret - The key that the site shows beside its QR code, or a function that reads it.
 * @param options - Settings for a site that does not use the usual ones.
 * @returns A function that makes the code of this moment.
 *
 * @public
 */
export function totp(secret: TSecret, options: ITotpOptions = {}): ITotp {
    const { digits = 6, period = 30, algorithm = 'SHA1' } = options;
    /**
     * Makes the code of this moment.
     *
     * @returns The digits.
     */
    const code = async (): Promise<string> => {
        const key = decodeBase32(await resolveSecret(secret, 'the secret of totp()'));
        const counter = Buffer.alloc(8);
        counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / period)));
        const hash = createHmac(algorithm, key).update(counter).digest();
        const offset = hash.readUInt8(hash.length - 1) % 16;
        const number = (hash.readUInt32BE(offset) % 2 ** 31) % 10 ** digits;
        return String(number).padStart(digits, '0');
    };
    return Object.assign(code, { secret });
}

/**
 * Whether a value makes codes, so that its secret has to be hashed instead of a code.
 *
 * @param value - An input of a login, or an item of a fingerprint.
 * @returns `true` for what {@link totp} returned.
 *
 * @internal
 */
export function isTotp(value: unknown): value is ITotp {
    return typeof value === 'function' && 'secret' in value;
}
