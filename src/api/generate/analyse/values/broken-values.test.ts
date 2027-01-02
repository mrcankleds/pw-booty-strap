import { describe, expect, test } from 'bun:test';
import { brokenFields } from './broken-values.ts';
import { sampleOf } from './samples/index.ts';
import { SchemaReader } from '../SchemaReader.ts';

/** Every way to break one field, as `problem: code`. */
function problemsOf(property: object, required: readonly string[] = []): readonly string[] {
    const schema = { type: 'object', required, properties: { size: property } };
    return brokenFields({ schemas: new SchemaReader({}), variant: 0 }, schema).map(
        ({ problem, field, code }) => `${problem}: ${field} = ${code}`,
    );
}

describe('brokenFields', () => {
    test('leaves out each required field', () => {
        expect(problemsOf({}, ['size'])).toEqual(['without size: size = undefined']);
    });

    test.each([
        [
            'text',
            { type: 'string', minLength: 2, maxLength: 40, pattern: '^[a-z]+$' },
            [
                'with size as an object: size = {}',
                "with size too short: size = 'x'",
                "with size too long: size = 'x'.repeat(41)",
                "with size not matching its pattern: size = '~~~'",
            ],
        ],
        [
            'a format',
            { type: 'string', format: 'email' },
            [
                'with size as an object: size = {}',
                "with size not a valid email: size = 'not-valid'",
            ],
        ],
        [
            'a whole number',
            { type: 'integer', minimum: 0, exclusiveMaximum: 10 },
            [
                "with size as text: size = 'text'",
                'with size as a fraction: size = 0.5',
                'with size too small: size = -1',
                'with size too large: size = 10',
            ],
        ],
        [
            'a multiple',
            { type: 'number', multipleOf: 0.5 },
            ["with size as text: size = 'text'", 'with size not a multiple of 0.5: size = 0.75'],
        ],
        [
            'allowed values',
            { type: 'string', enum: ['s', 'l'] },
            [
                'with size as an object: size = {}',
                "with size not one of the allowed values: size = 'not-allowed'",
            ],
        ],
        [
            'allowed numbers',
            { type: 'integer', enum: [1, 4] },
            [
                "with size as text: size = 'text'",
                'with size not one of the allowed values: size = 5',
            ],
        ],
        [
            'a list',
            { type: 'array', minItems: 1, maxItems: 2, items: { type: 'boolean' } },
            [
                "with size as text: size = 'text'",
                'with size holding too few items: size = []',
                'with size holding too many items: size = Array.from({ length: 3 }, () => (true))',
                "with size[0] as text: size = ['text']",
            ],
        ],
        [
            'an object, whose other fields stay valid',
            {
                type: 'object',
                required: ['wide', 'high'],
                properties: { wide: { type: 'boolean' }, high: { type: 'boolean' } },
            },
            [
                "with size as text: size = 'text'",
                'without size.wide: size = { wide: undefined, high: true }',
                "with size.wide as text: size = { wide: 'text', high: true }",
                'without size.high: size = { wide: true, high: undefined }',
                "with size.high as text: size = { wide: true, high: 'text' }",
            ],
        ],
    ])('breaks each rule of %s', (_name, property, expected) => {
        expect(problemsOf(property)).toEqual(expected);
    });

    test.each([
        ['a field that the server sets', { type: 'string', readOnly: true }],
        ['a field of several types', { type: ['string', 'integer'], minLength: 2 }],
        ['a field that says nothing', {}],
    ])('leaves %s alone', (_name, property) => {
        expect(problemsOf(property)).toEqual([]);
    });

    test('leaves out limits that a request cannot break exactly', () => {
        expect(problemsOf({ type: 'integer', maximum: 2 ** 63 })).toEqual([
            "with size as text: size = 'text'",
            'with size as a fraction: size = 1.5',
        ]);
        expect(problemsOf({ type: 'string', maxLength: 1_000_000 })).toHaveLength(1);
    });

    test('stops inside an object that contains itself', () => {
        const node = { $ref: '#/components/schemas/Node' };
        const document = {
            components: { schemas: { Node: { type: 'object', properties: { next: node } } } },
        };
        const problems = brokenFields(
            { schemas: new SchemaReader(document), variant: 0 },
            node,
        ).map(({ problem }) => problem);
        expect(problems).toContain('with next as text');
        expect(problems.length).toBeLessThan(5);
    });

    test('fills in a nested object no deeper than the body itself', () => {
        const names = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => `Table${String(index)}`);
        const refTo = (index: number): object => ({
            $ref: `#/components/schemas/${names[index % names.length] ?? ''}`,
        });
        const tables = names.map((name, index) => {
            const text = { type: 'string', maxLength: 9 };
            const properties = { text, left: refTo(index + 1), right: refTo(index + 2) };
            return [name, { type: 'object', properties }] as const;
        });
        const context = {
            schemas: new SchemaReader({ components: { schemas: Object.fromEntries(tables) } }),
            variant: 0,
        };
        /** How many objects are inside one another. */
        const depthOf = (code: string): number => {
            let [depth, deepest] = [0, 0];
            for (const { 0: brace } of code.matchAll(/[{}]/gu)) {
                depth += brace === '{' ? 1 : -1;
                deepest = Math.max(deepest, depth);
            }
            return deepest;
        };
        const body = depthOf(sampleOf(context, refTo(0), 'body') ?? '');
        const changes = brokenFields(context, refTo(0)).map(({ code }) => depthOf(`{ ${code} }`));
        expect(body).toBe(4);
        expect(Math.max(...changes)).toBeLessThanOrEqual(body);
    });
});
