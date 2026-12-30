import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import { introspectionIn, isGraphqlApi } from './schema-kind.ts';

let project = '';
beforeAll(async () => {
    project = await mkdtemp(join(tmpdir(), 'pb-kind-'));
    await mkdir(join(project, 'docs/api-schema'), { recursive: true });
    await writeFile(join(project, 'docs/api-schema/reviews.graphql'), 'type Query { a: Int }');
    await writeFile(join(project, 'asked.json'), '{"data":{"__schema":{}}}');
    await writeFile(join(project, 'openapi.json'), '{"openapi":"3.1.0"}');
    await writeFile(join(project, 'broken.json'), '{');
    for (const name of ['shop.graphql', 'shop2.GQL', 'shop3.graphqls', 'b.graphql', 'shop.yaml']) {
        await writeFile(join(project, name), '');
    }
});
afterAll(async () => {
    await removeFolder(project);
});

describe('isGraphqlApi', () => {
    test.each([
        ['shop.graphql', true],
        ['shop2.GQL', true],
        ['shop3.graphqls', true],
        [['shop.graphql', 'b.graphql'], true],
        ['shop.yaml', false],
        ['asked.json', true],
        ['openapi.json', false],
        ['broken.json', false],
        ['https://shop.test/graphql', true],
        ['https://shop.test/graphql/?v=2', true],
        ['https://shop.test/schema.graphql', true],
        ['https://shop.test/openapi.json', false],
        ['https://shop.test/graphql-docs/openapi.json', false],
        [{ url: 'https://shop.test/api/graphql', identity: 'admin' }, true],
    ])('%j is one: %p', async (schema, expected) => {
        expect(await isGraphqlApi('shop', { schema }, project)).toBe(expected);
    });

    test('goes by `type` first', async () => {
        const schema = 'https://shop.test/query';
        expect(await isGraphqlApi('shop', { schema, type: 'graphql' }, project)).toBe(true);
        expect(await isGraphqlApi('shop', { schema: 'a.graphql', type: 'openapi' }, project)).toBe(
            false,
        );
    });

    test('finds a schema in the default place', async () => {
        expect(await isGraphqlApi('reviews', {}, project)).toBe(true);
    });
});

test('introspectionIn finds the schema in an answer or on its own', () => {
    expect(introspectionIn({ __schema: {} })).toEqual({ __schema: {} });
    expect(introspectionIn({ data: { __schema: {} } })).toEqual({ __schema: {} });
    expect(introspectionIn({ data: null })).toBeUndefined();
    expect(introspectionIn('text')).toBeUndefined();
});
