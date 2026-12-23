import { describe, expect, test } from 'bun:test';
import { constants, createHmac, generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { decodeJwtExpiry, jwt, signJwt } from './jwt.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';

/** Splits a compact JWT into its decoded header, payload and raw signature. */
function parts(token: string): {
    readonly header: Record<string, unknown>;
    readonly payload: Record<string, unknown>;
    readonly signature: Buffer;
    readonly input: string;
} {
    const [header = '', payload = '', signature = ''] = token.split('.');
    return {
        header: JSON.parse(Buffer.from(header, 'base64url').toString()) as Record<string, unknown>,
        payload: JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<
            string,
            unknown
        >,
        signature: Buffer.from(signature, 'base64url'),
        input: `${header}.${payload}`,
    };
}

/** Exports a private key as PEM. */
function pem(key: KeyObject): string {
    return key.export({ type: 'pkcs8', format: 'pem' });
}

const NOW = 1_700_000_000_000;

describe('signJwt', () => {
    test('signs HS256 with iat, exp and claims', async () => {
        const token = await signJwt(
            {
                algorithm: 'HS256',
                key: 'secret',
                maxAge: 60_000,
                claims: { sub: 'me' },
                keyId: 'k1',
            },
            NOW,
        );
        const decoded = parts(token);
        expect(decoded.header).toEqual({ alg: 'HS256', typ: 'JWT', kid: 'k1' });
        expect(decoded.payload).toEqual({ iat: 1_700_000_000, exp: 1_700_000_060, sub: 'me' });
        expect(
            decoded.signature.equals(createHmac('sha256', 'secret').update(decoded.input).digest()),
        ).toBe(true);
    });

    test('lets claims override iat and exp', async () => {
        const token = await signJwt(
            { algorithm: 'HS256', key: 'k', maxAge: 60_000, claims: { exp: 5 } },
            NOW,
        );
        expect(parts(token).payload['exp']).toBe(5);
    });

    test('signs RS256', async () => {
        const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
        const decoded = parts(
            await signJwt({ algorithm: 'RS256', key: pem(privateKey), maxAge: 1_000 }),
        );
        expect(verify('sha256', Buffer.from(decoded.input), publicKey, decoded.signature)).toBe(
            true,
        );
    });

    test('signs PS256', async () => {
        const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
        const decoded = parts(
            await signJwt({ algorithm: 'PS256', key: pem(privateKey), maxAge: 1_000 }),
        );
        const ok = verify(
            'sha256',
            Buffer.from(decoded.input),
            {
                key: publicKey,
                padding: constants.RSA_PKCS1_PSS_PADDING,
                saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
            },
            decoded.signature,
        );
        expect(ok).toBe(true);
    });

    test('signs ES256 in JOSE r||s form', async () => {
        const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
        const decoded = parts(
            await signJwt({ algorithm: 'ES256', key: pem(privateKey), maxAge: 1_000 }),
        );
        expect(decoded.signature.length).toBe(64);
        const ok = verify(
            'sha256',
            Buffer.from(decoded.input),
            { key: publicKey, dsaEncoding: 'ieee-p1363' },
            decoded.signature,
        );
        expect(ok).toBe(true);
    });

    test('signs EdDSA', async () => {
        const { privateKey, publicKey } = generateKeyPairSync('ed25519');
        const decoded = parts(
            await signJwt({ algorithm: 'EdDSA', key: pem(privateKey), maxAge: 1_000 }),
        );
        expect(verify(null, Buffer.from(decoded.input), publicKey, decoded.signature)).toBe(true);
    });

    test('rejects a missing key without echoing anything', async () => {
        expect(
            await rejectionOf(signJwt({ algorithm: 'HS256', key: () => undefined, maxAge: 1_000 })),
        ).toMatch(/Missing secret/u);
    });
});

describe('decodeJwtExpiry', () => {
    test('rejects keys that do not suit the algorithm, without echoing them', async () => {
        const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
        const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
        const rsaPem = pem(rsa.privateKey);
        const cases: [Parameters<typeof signJwt>[0], string][] = [
            [{ algorithm: 'HS256', key: rsaPem, maxAge: 60_000 }, 'HS256 needs a shared secret'],
            [{ algorithm: 'RS256', key: 'shared-secret', maxAge: 60_000 }, 'not a PEM private key'],
            [
                {
                    algorithm: 'RS256',
                    key: rsa.publicKey.export({ type: 'spki', format: 'pem' }),
                    maxAge: 60_000,
                },
                'not a PEM private key',
            ],
            [{ algorithm: 'ES256', key: rsaPem, maxAge: 60_000 }, 'it is a rsa key'],
            [{ algorithm: 'ES256', key: pem(p384.privateKey), maxAge: 60_000 }, 'does not suit'],
            [{ algorithm: 'EdDSA', key: rsaPem, maxAge: 60_000 }, 'does not suit EdDSA'],
        ];
        for (const [options, message] of cases) {
            const failure = await rejectionOf(signJwt(options));
            expect(failure).toContain(message);
            expect(failure).not.toContain('PRIVATE KEY');
            expect(failure).not.toContain('shared-secret');
        }
    });

    test('never signs with an algorithm outside the list, such as none', async () => {
        const none: Parameters<typeof signJwt>[0] = {
            algorithm: 'HS256',
            key: 'k',
            maxAge: 60_000,
        };
        // Untyped callers can pass any string.
        Object.assign(none, { algorithm: 'none' });
        expect(await rejectionOf(signJwt(none))).toContain('Unsupported JWT algorithm "none"');
    });

    test('reads exp in milliseconds', async () => {
        const token = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 10_000 }, NOW);
        expect(decodeJwtExpiry(token)).toBe(NOW + 10_000);
    });

    test('rounds a lifetime up to a whole second, so a short one is not expired at once', async () => {
        const token = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 500 }, NOW);
        expect(decodeJwtExpiry(token)).toBe(NOW + 1000);
    });

    test.each([
        'opaque',
        'a.b.c',
        'a.e30.c',
        `a.${Buffer.from('[1]').toString('base64url')}.c`,
        `a.${Buffer.from('{"exp":"x"}').toString('base64url')}.c`,
    ])('returns undefined for %p', (token) => {
        expect(decodeJwtExpiry(token)).toBeUndefined();
    });
});

describe('jwt provider', () => {
    test('mints a token with its expiry and is not persisted', async () => {
        const provider = jwt({ algorithm: 'HS256', key: 'k', maxAge: 120_000 });
        const token = await provider.acquire({
            fetch: globalThis.fetch,
            log: { debug: () => undefined, warn: () => undefined },
        });
        expect(provider.persist).toBe(false);
        expect(token.tokenType).toBe('Bearer');
        expect(token.expiresAt).toBeGreaterThan(Date.now());
        expect(decodeJwtExpiry(await provider.sign())).toBeGreaterThan(Date.now());
    });
});
