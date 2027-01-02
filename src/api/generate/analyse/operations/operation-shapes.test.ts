import { describe, expect, test } from 'bun:test';
import { operationShapes } from './operation-shapes.ts';
import { SpecDocument } from '../SpecDocument.ts';

const TEXT = { type: 'string' };
const NUMBER = { type: 'integer' };
const DRINK = { schema: { type: 'object', properties: { name: TEXT } } };
const JSON_BODY = { 'application/json': DRINK };

describe('operationShapes', () => {
    test('reads bodies, parameters and statuses of OpenAPI 3', () => {
        const document = {
            components: { examples: { Tea: { value: 'tea' } } },
            paths: {
                '/drinks/{id}': {
                    parameters: [{ name: 'id', in: 'path', required: true, schema: NUMBER }],
                    put: {
                        operationId: 'putDrink',
                        parameters: [{ name: 'dry', in: 'query', schema: TEXT, example: 'yes' }],
                        requestBody: {
                            content: {
                                'text/plain': { schema: NUMBER },
                                'application/json': {
                                    schema: TEXT,
                                    examples: { tea: { $ref: '#/components/examples/Tea' } },
                                },
                            },
                        },
                        responses: {
                            404: { description: 'none' },
                            201: { content: { 'application/json': { schema: NUMBER } } },
                            200: { content: { 'application/json': { schema: TEXT } } },
                        },
                    },
                },
            },
        };
        expect(operationShapes(new SpecDocument(document, '3.1')).get('putDrink')).toEqual({
            body: {
                type: 'application/json',
                schema: TEXT,
                example: 'tea',
                partTypes: new Map(),
            },
            response: TEXT,
            parameters: [
                { place: 'path', name: 'id', required: true, schema: NUMBER, example: undefined },
                { place: 'query', name: 'dry', required: false, schema: TEXT, example: 'yes' },
            ],
            statuses: ['200', '201', '404'],
            unsupported: undefined,
        });
    });

    test('reads the body and parameters of Swagger 2.0', () => {
        const query = { name: 'dry', in: 'query', type: 'string' };
        const document = {
            swagger: '2.0',
            paths: {
                '/drinks': {
                    post: {
                        operationId: 'addDrink',
                        parameters: [{ name: 'drink', in: 'body', schema: TEXT }, query],
                        responses: { 201: { schema: NUMBER }, default: {} },
                    },
                    get: { operationId: 'listDrinks', responses: { 204: {} } },
                },
            },
        };
        const shapes = operationShapes(new SpecDocument(document, '2.0'));
        expect(shapes.get('addDrink')).toMatchObject({
            body: { type: undefined, schema: TEXT },
            response: NUMBER,
            parameters: [{ name: 'dry', schema: query }],
            statuses: ['201', 'default'],
        });
        expect(shapes.get('listDrinks')).toMatchObject({ body: undefined, response: undefined });
    });

    /** What stops a test from calling an operation that takes and answers these media types. */
    function unsupportedIn(takes: unknown, gives: unknown) {
        const operation = {
            operationId: 'addDrink',
            requestBody: { content: takes },
            responses: { 201: { content: gives } },
        };
        const document = { paths: { '/drinks': { post: operation } } };
        return operationShapes(new SpecDocument(document, '3.1')).get('addDrink')?.unsupported;
    }

    test.each(['application/xml', 'text/xml', 'application/soap+xml; charset=utf-8'])(
        'finds a body that is only %s',
        (type) => {
            expect(unsupportedIn({ [type]: DRINK }, JSON_BODY)).toEqual({ part: 'request', type });
            expect(unsupportedIn(JSON_BODY, { [type]: DRINK })).toEqual({ part: 'response', type });
        },
    );

    test('reads the media types that a form gives its parts', () => {
        const media = { ...DRINK, encoding: { photo: { contentType: 'image/png' }, name: {} } };
        const post = {
            operationId: 'addDrink',
            requestBody: { content: { 'multipart/form-data': media } },
        };
        const shape = operationShapes(
            new SpecDocument({ paths: { '/drinks': { post } } }, '3.1'),
        ).get('addDrink');
        expect(shape?.body?.partTypes).toEqual(new Map([['photo', 'image/png']]));
    });

    test.each([
        [['application/x-www-form-urlencoded'], 'application/x-www-form-urlencoded'],
        [undefined, 'multipart/form-data'],
    ])('reads the form fields of Swagger 2.0 sent as %j as one body', (consumes, type) => {
        const photo = { name: 'photo', in: 'formData', type: 'file' };
        const name = { name: 'name', in: 'formData', required: true, type: 'string' };
        const post = { operationId: 'addDrink', parameters: [name, photo], consumes };
        const shape = operationShapes(
            new SpecDocument({ paths: { '/drinks': { post } } }, '2.0'),
        ).get('addDrink');
        expect(shape).toMatchObject({
            body: {
                type,
                schema: {
                    type: 'object',
                    required: ['name'],
                    properties: { name, photo: { type: 'string', format: 'binary' } },
                },
            },
            parameters: [],
        });
    });

    test('reads the example of OpenAPI 3.2, which is called dataValue', () => {
        const media = { ...DRINK, examples: { tea: { dataValue: { name: 'tea' } } } };
        const post = {
            operationId: 'addDrink',
            requestBody: { content: { 'application/json': media } },
        };
        const shape = operationShapes(
            new SpecDocument({ paths: { '/drinks': { post } } }, '3.1'),
        ).get('addDrink');
        expect(shape?.body?.example).toEqual({ name: 'tea' });
    });

    test.each([
        ['JSON beside XML', { 'application/xml': DRINK, ...JSON_BODY }],
        ['any type', { '*/*': DRINK }],
        ['XML as text', { 'text/xml': { schema: TEXT } }],
        ['XML as a file', { 'application/xml': { schema: { ...TEXT, format: 'binary' } } }],
        ['XML without a schema', { 'application/xml': {} }],
    ])('can read %s', (_kind, content) => {
        expect(unsupportedIn(JSON_BODY, content)).toBeUndefined();
    });

    test('reads the media types of Swagger 2.0 from the operation, or else the document', () => {
        const post = (lists: object) => ({
            operationId: 'addDrink',
            parameters: [{ name: 'drink', in: 'body', schema: DRINK.schema }],
            responses: { 201: DRINK },
            ...lists,
        });
        const unsupported = (lists: object, all: object) =>
            operationShapes(
                new SpecDocument(
                    { swagger: '2.0', ...all, paths: { '/drinks': { post: post(lists) } } },
                    '2.0',
                ),
            ).get('addDrink')?.unsupported;
        const xml = ['application/xml', 'text/xml'];
        const both = [...xml, 'application/json'];

        expect(unsupported({}, { consumes: xml })).toEqual({
            part: 'request',
            type: 'application/xml',
        });
        expect(unsupported({}, { consumes: both, produces: xml })).toEqual({
            part: 'response',
            type: 'application/xml',
        });
        expect(unsupported({}, { consumes: both, produces: both })).toBeUndefined();
        expect(unsupported({ consumes: both, produces: both }, { produces: xml })).toBeUndefined();
        expect(unsupported({}, {})).toBeUndefined();
    });
});
