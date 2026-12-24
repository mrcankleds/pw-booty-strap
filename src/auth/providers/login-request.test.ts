import { describe, expect, test } from 'bun:test';
import { signJwt } from './jwt.ts';
import { loginRequest } from './login-request.ts';
import type { ITokenProviderContext } from '../types.ts';

/** A context whose clock is fixed and whose login always answers with `token`. */
function contextAnswering(token: string): ITokenProviderContext {
    return {
        fetch: Object.assign(async () => Promise.resolve(Response.json({ token })), {
            preconnect: () => undefined,
        }),
        log: { debug: () => undefined, warn: () => undefined },
        now: () => 5_000,
    };
}

const OPTIONS = { url: 'https://app.example.test/login', extract: { json: 'token' } };

describe('loginRequest lifetime', () => {
    test('maxAge is in milliseconds', async () => {
        const token = await loginRequest({ ...OPTIONS, maxAge: 1500 }).acquire(
            contextAnswering('opaque'),
        );
        expect(token.expiresAt).toBe(6_500);
    });

    test('a JWT exp wins over maxAge', async () => {
        const jwt = await signJwt({ algorithm: 'HS256', key: 'k', maxAge: 100_000 }, 5_000);
        const token = await loginRequest({ ...OPTIONS, maxAge: 1500 }).acquire(
            contextAnswering(jwt),
        );
        expect(token.expiresAt).toBe(105_000);
    });

    test('lasts an hour without either', async () => {
        const token = await loginRequest(OPTIONS).acquire(contextAnswering('opaque'));
        expect(token.expiresAt).toBe(3_605_000);
    });

    test('has no expiresIn option', () => {
        // @ts-expect-error `maxAge`, in milliseconds, is the only lifetime option.
        loginRequest({ ...OPTIONS, expiresIn: 60 });
    });
});

describe('loginRequest body', () => {
    test.each(['GET', 'head'])('is refused with %s, which cannot carry one', async (method) => {
        const provider = loginRequest({ ...OPTIONS, method, body: { user: 'ada' } });
        const problem = await provider.acquire(contextAnswering('opaque')).catch(String);
        expect(problem).toContain(`cannot send a \`body\` with ${method}`);
    });
});

describe('loginRequest url', () => {
    test('is read from the environment when a token is needed', async () => {
        const sent: string[] = [];
        const context: ITokenProviderContext = {
            ...contextAnswering('opaque'),
            fetch: Object.assign(
                async (input: string | URL | Request) => {
                    sent.push(input instanceof Request ? input.url : String(input));
                    return Promise.resolve(Response.json({ token: 'opaque' }));
                },
                { preconnect: () => undefined },
            ),
        };
        // Unset for the first login, then set.
        const values = [undefined, OPTIONS.url];
        const provider = loginRequest({ ...OPTIONS, url: () => values.shift() });
        const problem = await provider.acquire(context).catch(String);
        expect(problem).toContain('loginRequest url');
        await provider.acquire(context);
        expect(sent).toEqual([OPTIONS.url]);
    });
});
