import { describe, expect, test } from 'bun:test';
import { limitFields } from './limit-values.ts';
import { SchemaReader } from '../SchemaReader.ts';

/** Lists the values at the limits of one field, by what they are. */
function limitsOf(schema: unknown, field = 'field', document = {}): Record<string, string> {
    const node = { type: 'object', properties: { [field]: schema } };
    return Object.fromEntries(
        limitFields({ schemas: new SchemaReader(document), variant: 0 }, node).map(
            ({ limit, code }) => [limit, code],
        ),
    );
}

describe('values at a limit', () => {
    test('are the shortest and longest text, of an exact length', () => {
        expect(limitsOf({ type: 'string', minLength: 1, maxLength: 80 }, 'name')).toEqual({
            'with the shortest name': 'textOfLength(1)',
            'with the longest name': 'textOfLength(80)',
        });
        expect(limitsOf({ type: 'string', minLength: 3, maxLength: 3 })).toEqual({
            'with the longest field': 'textOfLength(3)',
        });
    });

    test('are the smallest and largest number', () => {
        expect(limitsOf({ type: 'integer', minimum: 0, maximum: 99 }, 'stock')).toEqual({
            'with the smallest stock': '0',
            'with the largest stock': '99',
        });
        expect(limitsOf({ type: 'integer', exclusiveMinimum: 0, exclusiveMaximum: 10 })).toEqual({
            'with the smallest field': '1',
            'with the largest field': '9',
        });
        expect(limitsOf({ type: 'integer', minimum: 1, maximum: 10, multipleOf: 4 })).toEqual({
            'with the smallest field': '4',
            'with the largest field': '8',
        });
        expect(limitsOf({ type: 'number', minimum: 0.01, maximum: 99.99 })).toEqual({
            'with the smallest field': '0.01',
            'with the largest field': '99.99',
        });
        expect(limitsOf({ type: 'number', exclusiveMinimum: 0, multipleOf: 0.01 })).toEqual({
            'with the smallest field': '0.01',
        });
    });

    test('are the fewest and most items', () => {
        const items = { type: 'string', enum: ['a', 'b'] };
        expect(limitsOf({ type: 'array', items, minItems: 1, maxItems: 2 }, 'tags')).toEqual({
            'with the fewest tags': "['a']",
            'with the most tags': "['a', 'b']",
        });
    });

    test('are found inside another object too', () => {
        const city = { type: 'string', maxLength: 50 };
        const address = {
            type: 'object',
            required: ['zip'],
            properties: { city, zip: { type: 'string', const: 'M1' } },
        };
        expect(limitsOf(address, 'address')).toEqual({
            'with the longest address.city': "{ zip: 'M1', city: textOfLength(50) }",
        });
    });

    test('match the pattern of a text', () => {
        const pattern = '^[A-Z]{2,4}$';
        expect(limitsOf({ type: 'string', pattern, minLength: 2, maxLength: 4 })).toEqual({
            'with the shortest field': "'AA'",
            'with the longest field': "'AAAA'",
        });
    });
});

describe('what a correct API may refuse is left out', () => {
    const range = { type: 'integer', minimum: 1, maximum: 50 };
    const items = { type: 'object', properties: { productId: range, note: { type: 'string' } } };

    test.each([
        ['a text with a format', { type: 'string', format: 'email', maxLength: 254 }],
        ['a text whose pattern the value does not match', { pattern: '^x-[a-z]+$', maxLength: 80 }],
        ['a very long text', { type: 'string', maxLength: 10_001 }],
        ['an empty text', { type: 'string', minLength: 0 }],
        ['a number that is only the size of its type', { type: 'integer', maximum: 2_147_483_647 }],
        ['the other end of that type', { type: 'integer', minimum: -2_147_483_648 }],
        ['a decimal number with an open end', { type: 'number', exclusiveMinimum: 0 }],
        ['the same in the older way', { type: 'number', minimum: 0, exclusiveMinimum: true }],
        ['a value that only the server sets', { ...range, readOnly: true }],
        ['one of the allowed values', { type: 'integer', enum: [1, 2], maximum: 2 }],
        ['a list of other records', { type: 'array', items, minItems: 1 }],
        ['a long list', { type: 'array', items: { type: 'string' }, maxItems: 101 }],
        [
            'a list that needs more different values than there are',
            { type: 'array', items: { enum: ['a'] }, uniqueItems: true, maxItems: 2 },
        ],
        ['an object with another record in it', items],
        ['a value of one of several types', { type: ['string', 'integer'], maxLength: 5 }],
    ])('%s', (_name, schema) => {
        expect(limitsOf(schema)).toEqual({});
    });

    test.each(['orderId', 'order_id', 'id', 'customerIds', 'OrderID', 'device-uuid'])(
        'the identifier %s',
        (field) => {
            expect(limitsOf(range, field)).toEqual({});
        },
    );

    test('but not a name that only ends in the same letters', () => {
        expect(limitsOf(range, 'paid')).not.toEqual({});
    });

    test('an object that needs itself', () => {
        const node = {
            type: 'object',
            properties: { next: { $ref: '#/components/schemas/Node' }, size: range },
        };
        const found = limitsOf({ $ref: '#/components/schemas/Node' }, 'node', {
            components: { schemas: { Node: node } },
        });
        expect(Object.keys(found).length).toBeLessThan(10);
    });
});
