import { describe, expect, test } from 'bun:test';
import { renderApiData, renderDataIndex, renderTestData } from './emit-data.ts';
import {
    answers,
    dataOf,
    idIn,
    inputOf,
    json,
    NAMED,
    TOY,
    TOYS,
    type TPaths,
} from './testing/index.ts';

describe('data.ts', () => {
    test('makes a body and a record, and creates the parent first', () => {
        const paths = {
            ...TOYS,
            '/toys/{toyId}/parts': {
                ...idIn('toyId'),
                post: { operationId: 'addPart', requestBody: json(NAMED), responses: answers(201) },
            },
            '/toys/{toyId}/parts/{partId}': {
                parameters: [...idIn('toyId').parameters, ...idIn('partId').parameters],
                delete: { operationId: 'removePart', responses: answers(204) },
            },
        };
        const data = dataOf(paths);
        expect(data).toContain("    name: uniqueText('name'),");
        expect(data).toContain('export const createToy = DATA.record<');
        expect(data).toContain("'/toys', '/toys/{id}', { body: newToy });");
        expect(data).toMatch(/export const partParent = .+createToy\);/u);
        expect(data).toMatch(
            /export const createPart = .+\{ body: newPart, parent: partParent, isNumbered: true \}/u,
        );
        expect(data).toContain("import { createToy } from '../toys/data.js';");
    });

    test('says when only a header tells an identifier that is a number', () => {
        const pathsWith = (type: string, answer?: object): TPaths => ({
            '/toys': {
                post: { requestBody: json(NAMED), responses: answers(201, answer) },
            },
            '/toys/{id}': { ...TOYS['/toys/{id}'], ...idIn('id', type) },
        });
        expect(dataOf(pathsWith('integer'))).toContain('{ body: newToy, isNumbered: true }');
        expect(dataOf(pathsWith('string'))).toContain('{ body: newToy }');
        expect(dataOf(pathsWith('integer', TOY))).toContain('{ body: newToy }');
    });

    test.each([
        ['integer', 'string', '{ body: newToy, isNumbered: true }'],
        ['string', 'integer', '{ body: newToy, isNumbered: false }'],
        ['string', 'string', '{ body: newToy }'],
        ['integer', 'number', '{ body: newToy }'],
        [['integer', 'string'], 'string', '{ body: newToy }'],
    ])('converts an identifier that is %j in the path and %j in a body', (path, body, parts) => {
        const item = { type: 'object', properties: { id: { type: body } } };
        const answer = { type: 'object', properties: { data: item } };
        const paths = {
            '/toys': { post: { requestBody: json(NAMED), responses: answers(201, answer) } },
            '/toys/{id}': {
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: path } }],
                get: { responses: answers(200, answer) },
            },
        };
        expect(dataOf(paths)).toContain(parts);
    });

    test('names the fields that the schema gives no value for', () => {
        const coded = {
            type: 'object',
            required: ['code'],
            properties: { code: { type: 'string', pattern: '^[A-Z]{3}(?=x)' } },
        };
        const post = { requestBody: json(coded), responses: answers(201) };
        expect(dataOf({ '/toys': { post } })).toContain("() => ({}), ['code']);");
    });

    test('gives an identifier that the body needs a value of its own', () => {
        const withId = (required: readonly string[]) => ({ ...TOY, required });
        const post = (required: readonly string[]) => ({
            requestBody: json(withId(required)),
            responses: answers(201, TOY),
        });
        const pathsWith = (required: readonly string[]): TPaths => ({
            '/toys': { post: post(required) },
            '/toys/{id}': TOYS['/toys/{id}'] ?? {},
        });
        expect(dataOf(pathsWith(['id']))).toContain('    id: uniqueNumber(),');
        const optional = dataOf(pathsWith([]));
        expect(optional).not.toContain('    id: ');
        expect(optional).toContain("    name: uniqueText('name'),");
    });

    test('sends one field with a PATCH, one that comes back when there is any', () => {
        const pathsWith = (body: unknown, response: unknown): TPaths => ({
            '/toys/{id}': {
                ...idIn('id'),
                get: { responses: answers(200, response) },
                patch: {
                    operationId: 'changeToy',
                    requestBody: json(body),
                    responses: answers(200),
                },
            },
        });
        const integer = { type: 'integer' };
        const sizes = { type: 'object', properties: { size: integer, age: integer } };
        const changes = (paths: TPaths): string =>
            /const toyChanges = [^]+?\}\)\);/u.exec(dataOf(paths))?.[0] ?? '';
        const seen = { type: 'object', properties: { age: integer } };
        expect(changes(pathsWith(sizes, seen))).toMatch(/\(\{\n {4}age: \d+,\n\}\)/u);
        expect(changes(pathsWith(sizes, {}))).toMatch(/\(\{\n {4}size: \d+,\n\}\)/u);
    });

    test('leaves the changes of a JSON Patch to the user', () => {
        const content = { 'application/json-patch+json': { schema: { type: 'array', items: {} } } };
        const patch = { requestBody: { content }, responses: answers(200) };
        const data = dataOf({ '/toys/{id}': { ...idIn('id'), patch } });
        expect(data).toContain("('/toys', 'patch');");
    });

    test('gives the parameters that a method needs, or names those without a value', () => {
        const parameters = [
            { name: 'size', in: 'query', required: true, schema: { type: 'integer' } },
            { name: 'X-Shop', in: 'header', required: true, schema: { enum: ['north'] } },
            {
                name: 'code',
                in: 'query',
                required: true,
                schema: { type: 'string', pattern: '(?=x)' },
            },
            { name: 'page', in: 'query', schema: { type: 'integer' } },
        ];
        const get = { operationId: 'listToys', parameters, responses: answers(200) };
        expect(dataOf({ '/toys': { get } })).toContain(
            "'query' | 'headers'>>('/toys', 'get', () => ({ query: { size: 1 }, headers: { 'X-Shop': 'north' } }), ['code']);",
        );
    });

    test('keeps text from the schema inside its comment', () => {
        const get = { responses: answers(200) };
        const path = '/a*/{id}/b';
        const data = dataOf({ [path]: { ...idIn('id'), get } });
        expect(data).toContain(String.raw`/** What /a*\/{id}/b belongs to. */`);
    });
});

describe('what the tests of an API share', () => {
    test('knows the identities of the project, when it has any', () => {
        expect(renderApiData(inputOf(TOYS))).toContain('new TestData(SHOP_API, TEST_DATA);');
        const file = renderApiData(inputOf(TOYS, '../../../identities.js'));
        expect(file).toContain("import { IDENTITIES } from '../../../identities.js';");
        expect(file).toContain('new TestData(SHOP_API, TEST_DATA, IDENTITIES);');
    });

    test('is exported from one place', () => {
        const file = renderDataIndex(inputOf(TOYS), ['toys', 'shops']);
        expect(file).toContain("export { DATA } from './data.js';");
        expect(file).toContain("export * from './toys/data.js';");
        expect(file).toContain("export * from './shops/data.js';");
    });
});

describe('test-data.ts', () => {
    test('shows one setting, for an endpoint that has a POST', () => {
        const file = renderTestData('shop', inputOf(TOYS).models);
        expect(file).toStartWith('// Created once by pw-booty-strap. It is yours to edit');
        expect(file).toContain("export const TEST_DATA: TApiTestData<'shop', typeof test> = {");
        expect(file).toContain("    // '/toys': { post: { … }");
        expect(renderTestData('shop', [])).not.toContain('    //');
    });
});
