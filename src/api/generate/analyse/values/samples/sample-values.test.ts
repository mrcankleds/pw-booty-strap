import { describe, expect, test } from 'bun:test';
import { sampleFields, sampleOf } from './sample-values.ts';
import { SchemaReader } from '../../SchemaReader.ts';

const DOCUMENT = {
    components: {
        schemas: {
            Cat: {
                type: 'object',
                required: ['kind', 'lives'],
                properties: { kind: { type: 'string' }, lives: { type: 'integer' } },
            },
            Tree: {
                type: 'object',
                required: ['parent'],
                properties: { parent: { $ref: '#/components/schemas/Tree' } },
            },
            Size: { type: 'string', enum: ['small', 'large'] },
        },
    },
};
const refTo = (name: string) => ({ $ref: `#/components/schemas/${name}` });

/** The value for a new item, and the one that it changes to. */
function samplesOf(schema: unknown, name = 'note'): readonly (string | undefined)[] {
    return [0, 1].map((variant) =>
        sampleOf({ schemas: new SchemaReader(DOCUMENT), variant }, schema, name),
    );
}

describe('sampleOf', () => {
    test.each([
        ['a constant', { const: 'x' }, ["'x'", "'x'"]],
        ['the allowed values in turn', refTo('Size'), ["'small'", "'large'"]],
        ['an allowed value that is not null', { enum: [null, 3] }, ['3', '3']],
        ['a boolean', { type: 'boolean' }, ['true', 'false']],
        ['a number', { type: 'integer' }, ['1', '2']],
        ['a number between limits', { type: 'integer', minimum: 5, maximum: 5 }, ['5', '5']],
        ['a number outside exclusive limits', { type: 'integer', exclusiveMinimum: 5 }, ['6', '7']],
        [
            'a number outside the exclusive limits of OpenAPI 3.0',
            { type: 'integer', minimum: 5, exclusiveMinimum: true },
            ['6', '7'],
        ],
        ['a negative number', { type: 'number', maximum: -3 }, ['-3', '-4']],
        ['a multiple', { type: 'number', multipleOf: 0.1 }, ['1', '1.1']],
        ['a date', { type: 'string', format: 'date' }, ["'2030-01-15'", "'2030-02-16'"]],
        ['an empty list', { type: 'array', items: { type: 'integer' } }, ['[]', '[]']],
        [
            'a list that needs items',
            { type: 'array', minItems: 2, items: { type: 'integer' } },
            ['[1, 2]', '[2, 3]'],
        ],
        ['text for a pattern', { type: 'string', pattern: '^[A-Z]\\d$' }, ["'A1'", "'A1'"]],
        ['a nullable value', { type: ['integer', 'null'] }, ['1', '2']],
        ['the first choice', { oneOf: [refTo('Tree'), { type: 'integer' }] }, ['1', '2']],
        ['an object', refTo('Cat'), undefined],
    ])('makes %s', (_name, schema, expected) => {
        const samples = samplesOf(schema);
        if (expected === undefined) {
            expect(samples[0]).toBe("{ kind: uniqueText('kind'), lives: 1 }");
        } else {
            expect(samples).toEqual(expected);
        }
    });

    test('makes text that is unique and within its limits', () => {
        expect(samplesOf({ type: 'string' }, 'firstName')).toEqual([
            "uniqueText('first name')",
            "uniqueText('new-first name')",
        ]);
        expect(samplesOf({ type: 'string', maxLength: 10 })[0]).toBe("uniqueText('note', 10)");
        expect(samplesOf({ type: 'string', minLength: 15 })[0]).toBe("uniqueText('notexx')");
        expect(samplesOf({ type: 'string', format: 'email' })[0]).toBe(
            "uniqueText('test@example.com')",
        );
    });

    test('keeps an example, and makes it unique only where two records may not share it', () => {
        const example = { type: 'string', example: 'Tea' };
        expect(samplesOf(example, 'colour')[0]).toBe("'Tea'");
        expect(samplesOf(example, 'displayName')[0]).toBe("uniqueText('Tea')");
        expect(samplesOf({ type: 'string', examples: ['Tea', 'Mint'] })[0]).toBe("'Tea'");
        expect(samplesOf({ type: 'integer', default: 20, maximum: 20 })).toEqual(['20', '20']);
        expect(samplesOf({ type: 'integer', default: 20 })).toEqual(['20', '21']);
    });

    test('names the alternative of a discriminator', () => {
        const pet = (mapping?: object) => ({
            oneOf: [refTo('Cat')],
            discriminator: { propertyName: 'kind', mapping },
        });
        expect(samplesOf(pet())[0]).toBe("{ kind: 'Cat', lives: 1 }");
        expect(samplesOf(pet({ cat: '#/components/schemas/Cat' }))[0]).toBe(
            "{ kind: 'cat', lives: 1 }",
        );
    });

    test.each([
        ['an object that needs itself', refTo('Tree')],
        ['a file', { type: 'string', format: 'binary' }],
        ['text for a pattern it cannot guess', { type: 'string', pattern: '^GB\\d{12}$' }],
        ['text for a broken pattern', { type: 'string', pattern: '(' }],
        ['a number that cannot exist', { type: 'integer', minimum: 5, maximum: 4 }],
        ['a very long list', { type: 'array', minItems: 101, items: {} }],
        ['very long text', { type: 'string', minLength: 10_001 }],
        ['a choice with nothing to choose', { oneOf: [refTo('Tree')] }],
    ])('makes no value for %s', (_name, schema) => {
        expect(samplesOf(schema)).toEqual([undefined, undefined]);
    });
});

describe('sampleFields', () => {
    const context = { schemas: new SchemaReader(DOCUMENT), variant: 0 };
    const properties = {
        id: { type: 'integer', readOnly: true },
        colour: { type: 'string' },
        count: { type: 'integer' },
    };

    test('sends the required fields only, and names those it has no value for', () => {
        const schema = {
            type: 'object',
            required: ['id', 'count', 'tree'],
            properties: { ...properties, tree: refTo('Tree') },
        };
        const { fields, missing } = sampleFields(context, schema);
        expect([...fields]).toEqual([['count', '1']]);
        expect(missing).toEqual(['tree']);
    });

    test('sends every field that can be written when none is required', () => {
        const { fields } = sampleFields(context, { type: 'object', properties });
        expect([...fields.keys()]).toEqual(['colour', 'count']);
    });

    test('takes values from an example of the whole object', () => {
        const schema = { type: 'object', properties, example: { colour: 'red' } };
        expect(sampleFields(context, schema).fields.get('colour')).toBe("'red'");
        expect(sampleFields(context, schema, { colour: 'blue' }).fields.get('colour')).toBe(
            "'blue'",
        );
    });

    test('has nothing for a schema that is missing', () => {
        expect(sampleFields(context, undefined)).toEqual({ fields: new Map(), missing: [] });
    });
});

describe('values that would be guesses', () => {
    const pet = {
        type: 'object',
        required: ['petType'],
        properties: { petType: { type: 'string' } },
        discriminator: { propertyName: 'petType', mapping: { hound: '#/components/schemas/Dog' } },
    };
    const person = Object.fromEntries(
        Array.from({ length: 10 }, (_item, index) => [
            `relative${String(index)}`,
            { $ref: '#/components/schemas/Person' },
        ]),
    );
    const document = {
        components: {
            schemas: {
                Pet: pet,
                Dog: { allOf: [refTo('Pet'), { type: 'object' }] },
                Cat: { allOf: [refTo('Pet')] },
                Person: { type: 'object', properties: person },
            },
        },
    };
    const context = { schemas: new SchemaReader(document), variant: 1 };
    const needs = (properties: Record<string, unknown>) => ({
        type: 'object',
        required: Object.keys(properties),
        properties,
    });

    test('has no value for a required field that identifies another record', () => {
        const schema = needs({
            customerId: { type: 'integer' },
            order_id: { type: 'string', format: 'uuid' },
            id: { type: 'integer' },
            shopId: { type: 'integer', example: 5 },
            tagIds: { type: 'array', items: { type: 'integer' } },
        });
        const { fields, missing } = sampleFields(context, schema);
        expect(missing).toEqual(['customerId', 'order_id']);
        expect(Object.fromEntries(fields)).toEqual({ id: '2', shopId: '5', tagIds: '[]' });
        expect(sampleFields({ ...context, own: 'customerId' }, schema).missing).toEqual([
            'order_id',
        ]);
    });

    test('chooses an alternative of an object, with the properties that all of them share', () => {
        const alternative = needs({ size: { type: 'integer' } });
        for (const key of ['oneOf', 'anyOf']) {
            expect(sampleOf(context, { type: 'object', [key]: [alternative] }, 'x')).toBe(
                '{ size: 2 }',
            );
            const shared = { ...needs({ age: { type: 'integer' } }), [key]: [alternative] };
            expect([...sampleFields(context, shared).fields.keys()]).toEqual(['age', 'size']);
        }
    });

    test('stays small for many schemas that refer to each other', () => {
        const names = Array.from({ length: 12 }, (_, index) => `Node${String(index)}`);
        const links = Object.fromEntries(names.map((name) => [name.toLowerCase(), refTo(name)]));
        const schemas = Object.fromEntries(
            names.map((name) => [
                name,
                { type: 'object', properties: { label: { type: 'string' }, ...links } },
            ]),
        );
        const linked = { components: { schemas } };
        const code =
            sampleOf({ schemas: new SchemaReader(linked), variant: 0 }, refTo('Node0'), 'node') ??
            '';
        expect(code).toContain('label');
        expect(code.length).toBeLessThan(20_000);
    });

    test('fills in the items of a list that do not say what they require', () => {
        const lines = {
            type: 'array',
            minItems: 1,
            items: { type: 'object', properties: { amount: { type: 'integer' } } },
        };
        const order = { type: 'object', properties: { lines } };
        expect(sampleOf({ schemas: new SchemaReader({}), variant: 0 }, order, 'order')).toBe(
            '{ lines: [{ amount: 1 }] }',
        );
    });

    test('finishes at once for a schema with many references to itself', () => {
        expect(sampleOf(context, refTo('Person'), 'person')).toBe('{}');
    }, 1000);

    test('gives up at once on schemas that all require each other', () => {
        const names = 'abcdefghijkl'.match(/./gu)?.map((letter) => `Table-${letter}`) ?? [];
        const tables = names.map((name) => {
            const others = names.filter((other) => other !== name);
            return [
                name,
                needs(Object.fromEntries(others.map((other) => [other, refTo(other)]))),
            ] as const;
        });
        const circle = { components: { schemas: Object.fromEntries(tables) } };
        const { missing } = sampleFields(
            { schemas: new SchemaReader(circle), variant: 0 },
            refTo('Table-a'),
        );
        expect(missing).toEqual(names.slice(1));
    }, 1000);

    test('names a schema that inherits a discriminator, and leaves its base unnamed', () => {
        expect(sampleOf(context, refTo('Dog'), 'pet')).toBe("{ petType: 'hound' }");
        expect(sampleOf(context, refTo('Cat'), 'pet')).toBe("{ petType: 'Cat' }");
        expect(sampleFields(context, refTo('Pet')).missing).toEqual(['petType']);
    });

    test('keeps the only value that a schema allows for its discriminator', () => {
        const fixed = { type: 'object', properties: { petType: { const: 'puppy' } } };
        const schema = { allOf: [refTo('Pet'), fixed] };
        expect(sampleOf(context, schema, 'pet')).toBe("{ petType: 'puppy' }");
    });

    test('names the discriminator, and still says what else is missing', () => {
        const owned = { allOf: [refTo('Pet'), needs({ customerId: { type: 'integer' } })] };
        const schemas = { ...document.components.schemas, Owned: owned };
        const { fields, missing } = sampleFields(
            { schemas: new SchemaReader({ components: { schemas } }), variant: 1 },
            refTo('Owned'),
        );
        expect(fields.get('petType')).toBe("'Owned'");
        expect(missing).toEqual(['customerId']);
    });

    test('has no value for a format that it does not know', () => {
        expect(sampleOf(context, { type: 'string', format: 'phone' }, 'phone')).toBeUndefined();
    });
});
