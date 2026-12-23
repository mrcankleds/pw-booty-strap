import { describe, expect, mock, spyOn, test } from 'bun:test';
import * as z from 'zod';
import { LOGGER } from '../../../../log/index.ts';
import { validateMockBody } from '../../../playwright/mock.ts';
import type { TSecurityScheme } from '../../../types/index.ts';
import type { IApiDefinition } from '../../../types/index.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from './fetch.ts';
import {
    SECRET,
    context,
    echo,
    fetchFor,
    origin,
    useEchoServer,
} from '../../../testing/playwright-fetch.ts';

useEchoServer();

describe('createPlaywrightFetch credentials', () => {
    test('sends an API key in a header', async () => {
        const seen = await echo(
            fetchFor({ type: 'apiKey', in: 'header', name: 'X-API-Key' }),
            '/items/1',
            'secured',
        );
        expect(seen.headers['x-api-key']).toBe(SECRET);
    });

    test('sends an API key in the query', async () => {
        const seen = await echo(
            fetchFor({ type: 'apiKey', in: 'query', name: 'key' }),
            '/items/1?a=b',
            'secured',
        );
        expect(seen.url).toBe(`/v1/items/1?a=b&key=${SECRET}`);
    });

    test('sends an API key in a cookie', async () => {
        const seen = await echo(
            fetchFor({ type: 'apiKey', in: 'cookie', name: 'session' }),
            '/items/1',
            'secured',
        );
        expect(seen.headers['cookie']).toBe(`session=${SECRET}`);
    });

    test('sends HTTP bearer, and oauth2 and openIdConnect as bearer', async () => {
        for (const scheme of [
            { type: 'http', scheme: 'bearer' },
            { type: 'oauth2' },
            { type: 'openIdConnect' },
        ] as const) {
            const seen = await echo(fetchFor(scheme), '/items/1', 'secured');
            expect(seen.headers['authorization']).toBe(`Bearer ${SECRET}`);
        }
    });

    test('sends HTTP basic, base64-encoding user:password', async () => {
        const send = fetchFor(
            { type: 'http', scheme: 'basic' },
            { auth: { Scheme: () => 'ada:pw' } },
        );
        const seen = await echo(send, '/items/1', 'secured');
        expect(seen.headers['authorization']).toBe(`Basic ${btoa('ada:pw')}`);
    });

    test('a header that the caller sets is sent instead of the credential', async () => {
        const supplier = mock(() => SECRET);
        for (const [scheme, header] of [
            [{ type: 'http', scheme: 'bearer' }, 'authorization'],
            [{ type: 'apiKey', in: 'header', name: 'X-API-Key' }, 'x-api-key'],
        ] as const) {
            const send = fetchFor(scheme, { auth: { Scheme: supplier } });
            const init = { headers: { [header]: 'mine' } };
            const response = await send(`${origin}/v1/items/1`, init, 'secured');
            const seen = z.object({ headers: z.record(z.string(), z.string()) });
            expect(seen.parse(await response.json()).headers[header]).toBe('mine');
        }
        expect(supplier).not.toHaveBeenCalled();
    });

    test('applies credentials only to operations that list the scheme', async () => {
        const send = fetchFor({ type: 'apiKey', in: 'header', name: 'X-API-Key' });
        expect((await echo(send, '/open', 'open')).headers['x-api-key']).toBeUndefined();
        expect((await echo(send, '/unknown')).headers['x-api-key']).toBeUndefined();
        expect((await echo(send, '/items/9', 'secured')).headers['x-api-key']).toBe(SECRET);
    });
});

describe('createPlaywrightFetch alternatives and origins', () => {
    const header = (name: string): TSecurityScheme => ({ type: 'apiKey', in: 'header', name });
    const schemes = { A: header('X-A'), B: header('X-B') };

    function either(auth: IPlaywrightFetchOptions['auth'], groups: string[][]): TPlaywrightFetch {
        return createPlaywrightFetch(context, {
            auth,
            securitySchemes: schemes,
            baseUrl: `${origin}/v1`,
            operations: { op: { method: 'GET', path: '/x', security: groups } },
        });
    }

    test('uses the first group whose credentials are all non-empty', async () => {
        const send = either({ A: () => '', B: () => 'bee' }, [['A'], ['B']]);
        const seen = await echo(send, '/x', 'op');
        expect(seen.headers['x-b']).toBe('bee');
        expect(seen.headers['x-a']).toBeUndefined();
    });

    test('never sends the word undefined for a credential that is not set', async () => {
        // What `process.env.NAME` gives when tests run without a type check.
        const unset = Reflect.get.bind(undefined, {}, 'NAME') as () => string;
        const send = either({ A: unset, B: () => 'bee' }, [['A'], ['B']]);
        expect((await echo(send, '/x', 'op')).headers['x-a']).toBeUndefined();
        const only = either({ A: unset, B: unset }, [['A']]);
        await expect(only(`${origin}/v1/x`, undefined, 'op')).rejects.toThrow(
            'The credential for security scheme "A" is empty.',
        );
    });

    test('prefers an earlier satisfiable group and needs every scheme of a group', async () => {
        const both = either({ A: () => 'ay', B: () => 'bee' }, [['A', 'B'], ['B']]);
        expect((await echo(both, '/x', 'op')).headers['x-a']).toBe('ay');
        const partial = either({ A: () => '', B: () => 'bee' }, [['A', 'B'], ['B']]);
        const seen = await echo(partial, '/x', 'op');
        expect(seen.headers['x-b']).toBe('bee');
        expect(seen.headers['x-a']).toBeUndefined();
    });

    test('an anonymous group is satisfied without credentials', async () => {
        const send = either({ A: () => '' }, [['A'], []]);
        expect((await echo(send, '/x', 'op')).headers['x-a']).toBeUndefined();
    });

    test('fails clearly when no group is satisfied', async () => {
        const send = either({ A: () => '', B: () => '' }, [['A'], ['B']]);
        const failure = await send(`${origin}/v1/x`, undefined, 'op').then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(String(failure)).toContain('"A"');
    });

    test('sends none without a known operation id, or with another method', async () => {
        const send = fetchFor(header('X-API-Key'));
        for (const [method, id] of [
            ['GET', undefined],
            ['GET', 'missing'],
            ['GET', 'toString'],
            ['POST', 'secured'],
        ] as const) {
            const response = await send(`${origin}/v1/items/1`, { method }, id);
            expect(JSON.stringify(await response.json())).not.toContain(SECRET);
        }
    });

    test('works with an empty or root base path', async () => {
        for (const baseUrl of [origin, `${origin}/`]) {
            const send = fetchFor(header('X-API-Key'), { baseUrl });
            const response = await send(`${origin}/items/1`, undefined, 'secured');
            expect(JSON.stringify(await response.json())).toContain(SECRET);
        }
    });

    test('sends no credentials to another origin', async () => {
        const other = origin.replace('127.0.0.1', 'localhost');
        const send = fetchFor(header('X-API-Key'));
        const response = await send(`${other}/v1/items/1`, undefined, 'secured');
        expect(JSON.stringify(await response.json())).not.toContain(SECRET);
    });

    test('redacts the form-encoded credential from errors', async () => {
        const secret = 'a key!';
        const send = createPlaywrightFetch(context, {
            auth: { Scheme: () => secret },
            securitySchemes: { Scheme: { type: 'apiKey', in: 'query', name: 'key' } },
            operations: { secured: { method: 'GET', path: '/x', security: [['Scheme']] } },
            baseUrl: 'http://127.0.0.1:1',
        });
        const failure = await send('http://127.0.0.1:1/x', undefined, 'secured').then(
            () => undefined,
            (error: unknown) => error,
        );
        const text = String(failure);
        expect(text).not.toContain(secret);
        expect(text).not.toContain('a+key%21');
        expect(text).not.toContain(encodeURIComponent(secret));
    });
});

describe('createPlaywrightFetch secrecy', () => {
    test('errors name the scheme but never the credential', async () => {
        const scheme = { type: 'apiKey', in: 'header', name: 'X-API-Key' } as const;
        const cases = [
            fetchFor(scheme, { auth: { Scheme: () => '' } }),
            fetchFor(scheme, { securitySchemes: {} }),
            fetchFor(scheme, { auth: {} }),
        ];
        for (const send of cases) {
            const failure = await send(`${origin}/v1/items/1`, undefined, 'secured').then(
                () => undefined,
                (error: unknown) => error,
            );
            expect(failure).toBeInstanceOf(Error);
            expect(String(failure)).toContain('Scheme');
            expect(String(failure)).not.toContain(SECRET);
        }
    });

    test('an error from the request does not carry the credential', async () => {
        const send = createPlaywrightFetch(context, {
            auth: { Scheme: () => SECRET },
            securitySchemes: { Scheme: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
            operations: { secured: { method: 'GET', path: '/x', security: [['Scheme']] } },
        });
        const failure = await send('http://127.0.0.1:1/x', undefined, 'secured').then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(Error);
        expect(String(failure)).not.toContain(SECRET);
    });

    test('nothing is written to the console', async () => {
        const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
            spyOn(console, method),
        );
        await echo(fetchFor({ type: 'http', scheme: 'bearer' }), '/items/1', 'secured');
        for (const spy of spies) {
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        }
    });
});

describe('validateMockBody', () => {
    const definition: IApiDefinition = {
        slug: 'demo',
        baseUrl: 'http://127.0.0.1',
        sdk: {},
        operations: {
            getThing: {
                method: 'GET',
                path: '/things/{id}',
                security: [],
                response: z.object({ id: z.number() }),
            },
        },
        auth: {},
    };

    test('accepts a body that matches the response schema', async () => {
        const operation = await validateMockBody(definition, 'getThing', { id: 1 });
        expect(operation.path).toBe('/things/{id}');
    });

    test('rejects a body that fails the schema', async () => {
        const failure = await validateMockBody(definition, 'getThing', { id: 'x' }).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(String(failure)).toMatch(/does not match its response schema/u);
    });

    test('rejects an unknown operation', async () => {
        const failure = await validateMockBody(definition, 'nope', {}).then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(String(failure)).toMatch(/no operation/u);
    });
});

describe('createPlaywrightFetch logging', () => {
    test('debug output names the operation and schemes but never a credential', async () => {
        const lines: string[] = [];
        const stderr = spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
            lines.push(String(chunk));
            return true;
        });
        const previous = LOGGER.level;
        LOGGER.setLevel('debug');
        try {
            await echo(
                fetchFor({ type: 'apiKey', in: 'query', name: 'key' }),
                '/items/7?x=1',
                'secured',
            );
            await echo(fetchFor({ type: 'http', scheme: 'bearer' }), '/items/7', 'secured');
        } finally {
            LOGGER.setLevel(previous);
            stderr.mockRestore();
        }
        const output = lines.join('');
        expect(output).toContain('operation=secured');
        expect(output).toContain('security=[["Scheme"]]');
        expect(output).not.toContain(SECRET);
        expect(output).not.toContain('x=1');
        expect(output).not.toContain('127.0.0.1');
    });
});

describe('createPlaywrightFetch caller-supplied secrets', () => {
    test('a supplied Authorization header is scrubbed from errors and debug output', async () => {
        const lines: string[] = [];
        const stderr = spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
            lines.push(String(chunk));
            return true;
        });
        const previous = LOGGER.level;
        LOGGER.setLevel('debug');
        let failure: unknown;
        try {
            const send = createPlaywrightFetch(context, {
                auth: {},
                securitySchemes: {},
                operations: {},
            });
            failure = await send('http://127.0.0.1:1/x', {
                headers: { Authorization: 'Bearer s3cret' },
            }).then(
                () => undefined,
                (error: unknown) => error,
            );
        } finally {
            LOGGER.setLevel(previous);
            stderr.mockRestore();
        }
        expect(failure).toBeInstanceOf(Error);
        expect(String(failure)).not.toContain('s3cret');
        expect(lines.join('')).not.toContain('s3cret');
    });

    test('an apiKey query value supplied by the caller is scrubbed from errors', async () => {
        const send = createPlaywrightFetch(context, {
            auth: {},
            securitySchemes: { Key: { type: 'apiKey', in: 'query', name: 'key' } },
            operations: {},
        });
        const failure = await send('http://127.0.0.1:1/x?key=qs3cret').then(
            () => undefined,
            (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(Error);
        expect(String(failure)).not.toContain('qs3cret');
    });
});
