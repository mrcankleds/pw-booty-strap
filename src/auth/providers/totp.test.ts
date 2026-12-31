import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { resolveFingerprint } from '../runtime/token-store/helpers.ts';
import { isTotp, totp, type ITotpOptions } from './totp.ts';

/** The ASCII secret `12345678901234567890` of RFC 6238, repeated for the longer hashes. */
const SHA1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const SHA256 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====';
const SHA512 = `${SHA1.repeat(3)}GEZDGNA=`;

afterEach(() => {
    setSystemTime();
});

describe('totp', () => {
    // Appendix B of RFC 6238.
    test.each<[number, string, ITotpOptions, string]>([
        [59, SHA1, { algorithm: 'SHA1' }, '94287082'],
        [59, SHA256, { algorithm: 'SHA256' }, '46119246'],
        [59, SHA512, { algorithm: 'SHA512' }, '90693936'],
        [1_111_111_109, SHA1, {}, '07081804'],
        [1_234_567_890, SHA512, { algorithm: 'SHA512' }, '93441116'],
        [20_000_000_000, SHA1, {}, '65353130'],
    ])('gives the codes of the standard at %d s', async (seconds, secret, options, code) => {
        setSystemTime(new Date(seconds * 1000));
        expect(await totp(secret, { ...options, digits: 8 })()).toBe(code);
    });

    test('has six digits, and keeps a zero in front', async () => {
        setSystemTime(new Date(1_111_111_109_000));
        expect(await totp(SHA1)()).toBe('081804');
    });

    test('follows the period', async () => {
        setSystemTime(new Date(118_000));
        expect(await totp(SHA1, { digits: 8, period: 60 })()).toBe('94287082');
    });

    test('reads a secret as sites show it', async () => {
        setSystemTime(new Date(59_000));
        const spaced = 'gezd gnbv gy3t qojq-gezd gnbv gy3t qojq ';
        expect(await totp(() => spaced)()).toBe('287082');
    });

    test('reads padding at the end of a secret, and nowhere else', async () => {
        setSystemTime(new Date(59_000));
        expect(await totp(`${SHA1}== = `)()).toBe('287082');
        expect(await rejectionOf(totp('GEZD=GNBV')())).toContain('not Base32');
    });

    test('refuses a secret that is not Base32 without repeating it', async () => {
        const message = await rejectionOf(totp('not-a-secret-018')());
        expect(message).toContain('not Base32');
        expect(message).not.toContain('018');
    });

    test('says when there is no secret', async () => {
        expect(await rejectionOf(totp(() => undefined)())).toContain('the secret of totp()');
    });

    test('belongs to its secret, not to a code', async () => {
        const input = totp(async () => Promise.resolve(SHA1));
        expect(isTotp(input)).toBe(true);
        expect(isTotp(() => SHA1)).toBe(false);
        expect(await resolveFingerprint([['code', input]])).toEqual([['code', SHA1]]);
    });
});
