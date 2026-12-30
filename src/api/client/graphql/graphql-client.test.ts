import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { buildSchema, graphql, GraphQLError } from 'graphql';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import { renderSchema } from '../../generate/graphql/emit-schema.ts';
import type { IGraphqlDefinition, IGraphqlMeta, IIdentityHandle } from '../../types/index.ts';
import { ApiError } from '../ApiError.ts';
import { openClient } from '../open-client.ts';
import { createGraphqlClient, GraphqlError } from './index.ts';

// The queries run against `graphql` itself, with the meta data that the generator writes, so that a query
// which a real server would refuse fails here.

const FIXTURE = fileURLToPath(
    new URL('../../../../tests/api/fixtures/library.graphql', import.meta.url),
);

/** Any call of the client, whose types `tests/api/types.check.ts` checks. */
type TCall = ((...inputs: unknown[]) => Promise<unknown>) & {
    readonly raw: (...inputs: unknown[]) => Promise<Record<string, unknown>>;
};
interface ILooseClient {
    readonly query: Readonly<Record<string, TCall>>;
    readonly mutation: Readonly<Record<string, TCall>>;
    readonly send: (query: string, options?: object) => Promise<Record<string, unknown>>;
}

const BOOK = {
    __typename: 'Book',
    id: '1',
    title: 'Emma',
    cover: ({ size }: { size: number }) => `emma-${String(size)}.png`,
    length: 474,
    owner: { id: '7', name: 'Ada', friends: () => [{ id: '8', name: 'Bo' }] },
};
const FILM = {
    __typename: 'Film',
    id: '2',
    title: 'Alien',
    cover: ({ size }: { size: number }) => `alien-${String(size)}.png`,
    length: '1h 57m',
    owner: { city: 'London' },
};
const PERSON = { __typename: 'Person', id: '7', name: 'Ada', friends: () => [] };
const ROOT = {
    count: () => 2,
    media: ({ id }: { id: string }) => [BOOK, FILM].find((item) => item.id === id) ?? null,
    page: () => ({ nodes: [BOOK, FILM], next: null }),
    find: () => [BOOK, FILM, PERSON],
    search: ({ filter }: { filter: { kind: string } }) =>
        filter.kind === 'BOOK' ? [BOOK] : [FILM],
    removeBook: () => {
        throw new GraphQLError('Only Ada may remove Emma.', { extensions: { code: 'FORBIDDEN' } });
    },
    archive: ({ ids }: { ids: string[] }) => ids.length,
};

let folder = '';
let server: Server;
let context: APIRequestContext;
let meta: IGraphqlMeta;
let origin = '';
/** What the server received, newest last. */
const RECEIVED: { readonly headers: IncomingHttpHeaders; readonly body: string }[] = [];

beforeAll(async () => {
    const schema = buildSchema(await readFile(FIXTURE, 'utf8'), { assumeValidSDL: true });
    folder = await mkdtemp(join(tmpdir(), 'pb-graphql-'));
    const file = join(folder, 'schema.ts');
    await writeFile(file, renderSchema('library', schema));
    const module = (await import(pathToFileURL(file).href)) as { LIBRARY_SCHEMA: IGraphqlMeta };
    meta = module.LIBRARY_SCHEMA;
    server = createServer((incoming, outgoing) => {
        void (async () => {
            const body = await text(incoming);
            RECEIVED.push({ headers: incoming.headers, body });
            if (incoming.url === '/page') {
                outgoing.end('<html></html>');
                return;
            }
            if (incoming.url === '/closed' && incoming.headers.authorization !== 'Bearer fresh') {
                outgoing.writeHead(401, { 'content-type': 'application/json' });
                outgoing.end('{"errors":["no"]}');
                return;
            }
            const { query, variables } = JSON.parse(body) as {
                query: string;
                variables: Record<string, unknown>;
            };
            const answer = await graphql({
                schema,
                source: query,
                rootValue: ROOT,
                variableValues: variables,
            });
            outgoing.writeHead(200, { 'content-type': 'application/json' });
            outgoing.end(JSON.stringify(answer));
        })();
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('No TCP port.');
    }
    origin = `http://127.0.0.1:${String(address.port)}`;
    context = await playwrightRequest.newContext({ extraHTTPHeaders: { 'x-team': 'web' } });
});

afterAll(async () => {
    await context.dispose();
    server.close();
    await removeFolder(folder);
});

beforeEach(() => {
    RECEIVED.length = 0;
});

/** Describes the API at a path of the server. */
const definition = (path = '', extra: Partial<IGraphqlDefinition> = {}): IGraphqlDefinition => ({
    slug: 'library',
    baseUrl: `${origin}${path}`,
    sdk: {},
    operations: {},
    graphql: meta,
    auth: { token: () => '' },
    securitySchemes: { token: { type: 'http', scheme: 'bearer' } },
    ...extra,
});

/** Creates a client whose calls take anything. */
const clientOf = (api = definition()): ILooseClient =>
    createGraphqlClient(api, context) as unknown as ILooseClient;

/** What a promise was rejected with. */
const failureOf = async (promise: Promise<unknown> | undefined): Promise<unknown> =>
    promise?.then(
        () => undefined,
        (error: unknown) => error,
    );

/** The text of the last query. */
const lastQuery = (): string =>
    (JSON.parse(RECEIVED.at(-1)?.body ?? '{}') as { query: string }).query;

describe('a call', () => {
    test('needs neither arguments nor fields when the schema has none', async () => {
        expect(await clientOf().query['count']?.()).toBe(2);
        expect(lastQuery()).toBe('query count { count }');
    });

    test('asks only for the fields that were chosen', async () => {
        const page = await clientOf().query['page']?.({}, { nodes: { title: true } });

        expect(page).toEqual({ nodes: [{ title: 'Emma' }, { title: 'Alien' }] });
        expect(lastQuery()).toBe('query page { page { nodes { title } } }');
    });

    test('sends arguments as variables, also inside a selection', async () => {
        const media = await clientOf().query['media']?.(
            { id: '1' },
            { cover: { $: { size: 3 } }, title: undefined },
        );

        expect(media).toEqual({ cover: 'emma-3.png' });
        expect(JSON.parse(RECEIVED.at(-1)?.body ?? '')).toEqual({
            query: 'query media($media_id: ID!, $media_cover_size: Int) { media(id: $media_id) { cover(size: $media_cover_size) } }',
            variables: { media_id: '1', media_cover_size: 3 },
        });
    });

    test('takes lists and objects as arguments', async () => {
        const client = clientOf();

        expect(await client.mutation['archive']?.({ ids: ['1', '2'] })).toBe(2);
        expect(
            await client.query['search']?.(
                { filter: { kind: 'FILM', and: [{ kind: 'BOOK' }] } },
                { id: true },
            ),
        ).toEqual([{ id: '2' }]);
    });

    test('gives null for what is not there', async () => {
        expect(await clientOf().query['media']?.({ id: '9' }, { id: true })).toBeNull();
    });
});

describe('members of a union or an interface', () => {
    test('may have a field of the same name with another type', async () => {
        const found = await clientOf().query['find']?.(
            { text: 'a' },
            {
                $on: {
                    Book: {
                        length: true,
                        owner: { name: true, friends: { $: { first: 1 }, id: true } },
                    },
                    Film: { length: true, owner: { city: true } },
                },
            },
        );

        expect(found).toEqual([
            { __typename: 'Book', length: 474, owner: { name: 'Ada', friends: [{ id: '8' }] } },
            { __typename: 'Film', length: '1h 57m', owner: { city: 'London' } },
            { __typename: 'Person' },
        ]);
        expect(lastQuery()).toContain('length__Book: length');
    });

    test('may ask for a shared field with other arguments', async () => {
        const found = await clientOf().query['page']?.(
            {},
            {
                nodes: {
                    id: true,
                    cover: true,
                    $on: { Film: { cover: { $: { size: 9 } } } },
                },
            },
        );

        expect(found).toEqual({
            nodes: [
                { __typename: 'Book', id: '1', cover: 'emma-1.png' },
                { __typename: 'Film', id: '2', cover: 'alien-9.png' },
            ],
        });
    });

    test('can be told apart by their name alone', async () => {
        const found = await clientOf().query['find']?.({ text: 'a' }, { __typename: true });

        expect(found).toEqual([
            { __typename: 'Book' },
            { __typename: 'Film' },
            { __typename: 'Person' },
        ]);
    });
});

describe('a mistake', () => {
    test('in an argument names those that there are, and sends nothing', async () => {
        const client = clientOf();

        expect(
            String(await failureOf(client.query['media']?.({ di: '1' }, { id: true }))),
        ).toContain('"media" has no argument "di". It has: id.');
        expect(
            String(await failureOf(client.query['page']?.({}, { next: { $: { a: 1 } } }))),
        ).toContain('"next" has no argument "a". It has none.');
        expect(RECEIVED).toEqual([]);
    });

    test('of asking an object for nothing is explained', async () => {
        expect(String(await failureOf(clientOf().query['page']?.({}, { nodes: true })))).toContain(
            '"nodes" has fields of its own, so say which you want',
        );
    });
});

describe('an answer with errors', () => {
    test('rejects with their codes, although the status is 200', async () => {
        const failure = await failureOf(clientOf().mutation['removeBook']?.({ id: '1' }));

        expect(failure).toBeInstanceOf(GraphqlError);
        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({
            name: 'GraphqlError',
            status: 200,
            operationId: 'removeBook',
            errors: [
                { code: 'FORBIDDEN', path: ['removeBook'], extensions: { code: 'FORBIDDEN' } },
            ],
        });
        expect(String(failure)).toContain(
            'mutation removeBook answered with an error (FORBIDDEN).',
        );
        expect(String(failure)).not.toContain('Emma');
    });

    test('shows what the API says when the config allows it', async () => {
        const client = clientOf(definition('', { includeErrorBody: true }));

        expect(String(await failureOf(client.mutation['removeBook']?.({ id: '1' })))).toContain(
            '- Only Ada may remove Emma. (FORBIDDEN) at removeBook',
        );
        const refused = await failureOf(
            client.query['search']?.({ filter: { kind: 'BOOK' } }, { oops: true, nope: true }),
        );
        expect(String(refused)).toMatch(/answered with 2 errors \(no code\)\.\n- /u);
    });

    test('resolves from raw, which checks nothing', async () => {
        const answer = await clientOf().query['media']?.raw({ id: { wrong: true } }, { id: true });

        expect(answer).toMatchObject({ status: 200, data: undefined, errors: [{ path: [] }] });
        expect(answer?.['headers']).toBeInstanceOf(Headers);
    });

    test('that is no answer of a GraphQL API says to check the address', async () => {
        const failure = await failureOf(clientOf(definition('/page')).query['count']?.());

        expect(String(failure)).toContain(
            'has neither data nor errors, so check that the base URL',
        );
    });
});

describe('who sends it', () => {
    const auth = { token: () => 'secret' };

    test('is the identity, unless it is sent as nobody', async () => {
        const client = clientOf(definition('', { auth }));

        await client.query['count']?.();
        await client.query['count']?.raw({ anonymous: true });

        expect(RECEIVED.map(({ headers }) => headers.authorization)).toEqual([
            'Bearer secret',
            undefined,
        ]);
        expect(RECEIVED.map(({ headers }) => headers['x-team'])).toEqual(['web', undefined]);
    });

    test('gets a new token after a 401, but not for raw', async () => {
        let token = 'stale';
        const identity: IIdentityHandle = {
            name: 'ada',
            token: async (_credential, options) => {
                token = options?.rejected === token ? 'fresh' : token;
                return Promise.resolve(token);
            },
            header: async () => Promise.resolve(`Bearer ${token}`),
            invalidate: async () => Promise.resolve(),
            hasToken: () => true,
        };
        const api = definition('/closed', {
            auth: { token: async ({ identity: who }) => (await who?.token()) ?? '' },
        });
        const client = createGraphqlClient(api, context, {
            credentialContext: { identity, forceRefresh: false },
        }) as unknown as ILooseClient;

        const refused = await client.query['count']?.raw();
        expect(refused).toMatchObject({
            status: 401,
            errors: [{ message: 'The API gave no message.', code: undefined, extensions: {} }],
        });
        expect(RECEIVED).toHaveLength(1);
        expect(await client.query['count']?.()).toBe(2);
        expect(RECEIVED).toHaveLength(3);
    });
});

describe('send', () => {
    test('sends a query as text, with variables', async () => {
        const answer = await clientOf().send('query ($id: ID!) { media(id: $id) { id } }', {
            variables: { id: '2' },
            signal: new AbortController().signal,
        });

        expect(answer).toMatchObject({ data: { media: { id: '2' } }, errors: [] });
        expect(await clientOf().send('{ count }')).toMatchObject({ data: { count: 2 } });
    });
});

test('an API without mutations has none', () => {
    const { query, fields } = meta;
    expect(clientOf(definition('', { graphql: { query, fields } })).mutation).toEqual({});
});

test('openClient tells a GraphQL API by its schema', () => {
    const { slug, baseUrl, sdk, operations, auth } = definition();
    const plain = { slug, baseUrl, sdk, operations, auth };
    expect(openClient(definition(), context, {})).toHaveProperty('send');
    expect(openClient(plain, context, {})).not.toHaveProperty('send');
});
