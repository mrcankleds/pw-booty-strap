import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { buildSchema, graphqlSync, type GraphQLSchema } from 'graphql';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import type { TSchemaSetting } from '../../../define-config.ts';
import { loadGraphql } from './load-schema.ts';

const SHOP = 'type Query { price(id: ID!): Float }';

let project = '';
let server: Server | undefined;

beforeEach(async () => {
    project = await mkdtemp(join(tmpdir(), 'pb-load-graphql-'));
});
afterEach(async () => {
    server?.close();
    server = undefined;
    await removeFolder(project);
});

/** Answers each request with what `answer` gives for its path and body, and returns the address. */
async function serve(
    answer: (path: string, body: string, method: string) => string | undefined,
): Promise<string> {
    const listening = createServer((incoming, outgoing) => {
        void (async () => {
            const body = await text(incoming);
            const given = answer(incoming.url ?? '', body, incoming.method ?? '');
            outgoing.writeHead(given === undefined ? 400 : 200, {
                'content-type': 'application/json',
            });
            outgoing.end(given ?? '{"errors":[{"message":"Introspection is off."}]}');
        })();
    });
    server = listening;
    await new Promise<void>((resolve) => {
        listening.listen(0, '127.0.0.1', resolve);
    });
    const address = listening.address();
    return `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
}

/** Answers a query about a schema, as its API would. */
const introspect = (body: string): string => {
    const { query } = JSON.parse(body) as { query: string };
    return JSON.stringify(graphqlSync({ schema: buildSchema(SHOP), source: query }));
};

const queriesOf = (schema: GraphQLSchema): string[] =>
    Object.keys(schema.getQueryType()?.getFields() ?? {});
const load = async (setting?: TSchemaSetting, offline = false) =>
    loadGraphql('shop', setting, { cwd: project, offline });

describe('a schema in files', () => {
    test('is one file, in the default place without a setting', async () => {
        await mkdir(join(project, 'docs/api-schema'), { recursive: true });
        await writeFile(join(project, 'docs/api-schema/shop.graphql'), SHOP);

        expect(queriesOf((await load()).schema)).toEqual(['price']);
    });

    test('is a list of files that belong together', async () => {
        await writeFile(join(project, 'a.graphql'), SHOP);
        await writeFile(join(project, 'b.graphql'), 'extend type Query { count: Int }');

        const { schema, warnings } = await load(['a.graphql', 'b.graphql']);

        expect(queriesOf(schema)).toEqual(['price', 'count']);
        expect(warnings).toEqual([]);
    });

    test('is what an API said about itself, saved as JSON', async () => {
        await writeFile(
            join(project, 'shop.json'),
            introspect(JSON.stringify({ query: '{ __schema { queryType { name } } }' })),
        );
        await expect(load('shop.json')).rejects.toThrow(
            /^shop\.json is not a complete GraphQL schema: /u,
        );
        await writeFile(join(project, 'shop.json'), '{"openapi":"3.1.0"}');
        await expect(load('shop.json')).rejects.toThrow(
            'shop.json is not a GraphQL schema: it has no "__schema".',
        );
    });

    test('says what is wrong with it', async () => {
        await writeFile(join(project, 'shop.graphql'), 'type Query { price: ');
        await expect(load('shop.graphql')).rejects.toThrow(
            /^shop\.graphql is not a valid GraphQL schema: Syntax Error/u,
        );
    });

    test('may use the directives of a federated graph', async () => {
        await writeFile(join(project, 'shop.graphql'), 'type Query @shareable { price: Int }');
        expect(queriesOf((await load('shop.graphql')).schema)).toEqual(['price']);
    });
});

describe('a schema from an address', () => {
    test('is asked for, and kept for offline runs', async () => {
        const asked: string[] = [];
        const url = `${await serve((path, body, method) => {
            asked.push(`${method} ${path}`);
            return introspect(body);
        })}/graphql`;

        const { schema, ...first } = await load(url);
        expect(queriesOf(schema)).toEqual(['price']);
        expect(first).toEqual({
            warnings: [],
            snapshotPath: 'docs/api-schema/snapshots/shop.json',
            snapshotChanged: true,
        });
        expect((await load({ url, identity: 'admin' })).snapshotChanged).toBe(false);
        expect(queriesOf((await load(url, true)).schema)).toEqual(['price']);
        expect(asked).toEqual(['POST /graphql', 'POST /graphql']);
        expect(
            await readFile(join(project, 'docs/api-schema/snapshots/shop.json'), 'utf8'),
        ).toContain('"__schema"');
    });

    test('can be a file in the language of GraphQL', async () => {
        const url = `${await serve((_path, _body, method) => (method === 'GET' ? SHOP : undefined))}/shop.graphql`;
        expect(queriesOf((await load(url)).schema)).toEqual(['price']);
    });

    test.each([
        ['refuses to tell', undefined],
        ['answers with an error', '{"errors":[{"message":"no"}]}'],
        ['answers with a page', '<html></html>'],
    ])('says to save it as a file when the API %s', async (_name, answer) => {
        const url = `${await serve(() => answer)}/graphql`;
        await expect(load(url)).rejects.toThrow(
            /Then save it as a file, such as docs\/api-schema/u,
        );
    });

    test('can be cancelled', async () => {
        const url = `${await serve(() => undefined)}/graphql`;
        const failure = loadGraphql('shop', url, {
            cwd: project,
            offline: false,
            signal: AbortSignal.abort(new Error('Stopped.')),
        });
        await expect(failure).rejects.not.toThrow(/save it as a file/u);
    });
});
