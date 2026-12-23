import { describe, expect, test } from 'bun:test';
import { operationShapes } from './operation-shapes.ts';

const TEXT = { type: 'string' };
const NUMBER = { type: 'integer' };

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
        expect(operationShapes(document, '3.1').get('putDrink')).toEqual({
            body: { type: 'application/json', schema: TEXT, example: 'tea' },
            response: TEXT,
            parameters: [
                { place: 'path', name: 'id', required: true, schema: NUMBER, example: undefined },
                { place: 'query', name: 'dry', required: false, schema: TEXT, example: 'yes' },
            ],
            statuses: ['200', '201', '404'],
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
        const shapes = operationShapes(document, '2.0');
        expect(shapes.get('addDrink')).toMatchObject({
            body: { type: undefined, schema: TEXT },
            response: NUMBER,
            parameters: [{ name: 'dry', schema: query }],
            statuses: ['201', 'default'],
        });
        expect(shapes.get('listDrinks')).toMatchObject({ body: undefined, response: undefined });
    });
});
