import { describe, expect, test } from 'bun:test';
import { answers, filesOf, idIn, json, NAMED, titlesOf, type TPaths } from '../../testing/index.ts';

/** A field or a parameter, by name. */
type TSchemas = Readonly<Record<string, object>>;

const TEXT = { type: 'string' };
const NUMBER = { type: 'integer' };

/** Describes query parameters. */
const queries = (schemas: TSchemas, required = false): readonly object[] =>
    Object.entries(schemas).map(([name, schema]) => ({ name, in: 'query', required, schema }));

/** Describes toys whose list has some parameters. */
const toysWith = (
    fields: TSchemas,
    parameters: readonly object[],
    read: object = { type: 'object', properties: { id: NUMBER, ...fields } },
): TPaths => {
    const toy = { type: 'object', properties: { id: NUMBER, ...fields } };
    return {
        '/toys': {
            get: {
                operationId: 'listToys',
                parameters,
                responses: answers(200, { type: 'array', items: toy }),
            },
            post: { operationId: 'addToy', requestBody: json(NAMED), responses: answers(201, toy) },
        },
        '/toys/{id}': {
            ...idIn('id'),
            get: { operationId: 'getToy', responses: answers(200, read) },
        },
    };
};

/** Renders every test of an endpoint. */
const testsOf = (paths: TPaths, path = '/toys'): string =>
    [...filesOf(paths, path).values()].join('');

/** Lists the parameters that have a test. */
const testedIn = (paths: TPaths): readonly string[] =>
    titlesOf(testsOf(paths)).flatMap((title) => /filtered by (\S+)/u.exec(title)?.[1] ?? []);

describe('the tests of filters', () => {
    test('ask for the value of a record, and need every record in the answer to match', () => {
        const spec = testsOf(
            toysWith({ name: TEXT, age: NUMBER }, queries({ name: TEXT, age: NUMBER })),
        );
        expect(spec).toContain("test('GET /toys filtered by name lists only matches'");
        expect(spec).toContain('await createToy({ api });');
        expect(spec).toContain(
            "const value = DATA.filterValue('/toys', 'name', await toys.get(id), everything);",
        );
        expect(spec).toContain('await toys.get.withResponse({ query: { name: value } });');
        expect(spec).toContain(
            "expect(DATA.listedValues('/toys', 'name', data, { containing: value })).toEqual([value]);",
        );
        expect(spec).toContain("expect(DATA.listedValues('/toys', 'age', data)).toEqual([value]);");
    });

    test('compare text exactly when it cannot be searched for by a part of it', () => {
        const schemas = {
            state: { type: 'string', enum: ['active', 'inactive'] },
            code: { type: 'string', format: 'uuid' },
        };
        const spec = testsOf(toysWith(schemas, queries(schemas)));
        expect(spec.match(/filtered by/gu)).toHaveLength(2);
        expect(spec).not.toContain('containing');
    });

    test('leave out parameters whose meaning or value is not certain', () => {
        const fields = {
            name: TEXT,
            limit: NUMBER,
            sort: TEXT,
            age: NUMBER,
            made: { type: 'string', format: 'date-time' },
        };
        expect(testedIn(toysWith(fields, queries({ ...fields, age: TEXT, search: TEXT })))).toEqual(
            ['name'],
        );
        expect(testedIn(toysWith(fields, queries({ name: TEXT }, true)))).toEqual([]);
    });

    test('need a request that reads the field of one record', () => {
        const parameters = queries({ name: TEXT });
        const { '/toys': list = {} } = toysWith({ name: TEXT }, parameters);
        expect(testedIn({ '/toys': list })).toEqual([]);
        const read = { type: 'object', properties: { id: NUMBER } };
        expect(testedIn(toysWith({ name: TEXT }, parameters, read))).toEqual([]);
    });

    test('read a record that is inside another object', () => {
        const toy = { type: 'object', properties: { id: NUMBER, name: TEXT } };
        const read = { type: 'object', required: ['data'], properties: { data: toy } };
        expect(testsOf(toysWith({ name: TEXT }, queries({ name: TEXT }), read))).toContain(
            "DATA.filterValue('/toys', 'name', (await toys.get(id)).data, everything)",
        );
    });

    test('keep the parameters that every request needs', () => {
        const paths = toysWith({ name: TEXT }, [
            ...queries({ name: TEXT }),
            ...queries({ year: { ...NUMBER, example: 2030 } }, true),
        ]);
        const spec = testsOf(paths);
        expect(spec).toContain('const options = await listToysOptions({ api });');
        expect(spec).toContain('const everything = await toys.get(options);');
        expect(spec).toContain('{ ...options, query: { ...options.query, name: value } }');
    });

    test('list what belongs to the same parent', () => {
        const { '/toys': list = {}, '/toys/{id}': item = {} } = toysWith(
            { name: TEXT },
            queries({ name: TEXT }),
        );
        const paths: TPaths = {
            '/shops/{shop}/toys': { ...idIn('shop'), ...list },
            '/shops/{shop}/toys/{id}': {
                ...item,
                parameters: [...idIn('shop').parameters, ...idIn('id').parameters],
            },
        };
        const spec = testsOf(paths, '/shops/{shop}/toys');
        expect(spec).toContain('const everything = await toys.get(ids.shop);');
        expect(spec).toContain('toys.get.withResponse(ids.shop, { query: { name: value } });');
        expect(spec).not.toContain('Another one');
    });

    test('name every parent when there are several', () => {
        const { '/toys': list = {}, '/toys/{id}': item = {} } = toysWith(
            { name: TEXT },
            queries({ name: TEXT }),
        );
        const parents = [...idIn('town').parameters, ...idIn('shop-id').parameters];
        const path = '/towns/{town}/shops/{shop-id}/toys';
        const paths: TPaths = {
            [path]: { ...list, parameters: parents },
            [`${path}/{id}`]: { ...item, parameters: [...parents, ...idIn('id').parameters] },
        };
        expect(testsOf(paths, path)).toContain(
            "toys.get({ town: ids.town, 'shop-id': ids['shop-id'] });",
        );
    });
});
