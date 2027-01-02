import { describe, expect, test } from 'bun:test';
import { SchemaReader } from './SchemaReader.ts';

describe('a nullable schema that refers to itself', () => {
    const node = { $ref: '#/components/schemas/Loop' };
    const loop = (key: string) => ({
        components: { schemas: { Loop: { [key]: [node, { type: 'null' }] } } },
    });

    test.each(['anyOf', 'oneOf'])(
        'describes nothing, instead of recursing for ever (%s)',
        (key) => {
            const schemas = new SchemaReader(loop(key));
            expect(schemas.properties(node).size).toBe(0);
            expect(schemas.isObject(node)).toBe(false);
            expect(schemas.items(node)).toBeUndefined();
            expect(schemas.scalar(node)).toBeUndefined();
        },
    );

    test('is still read through when it is not a loop', () => {
        const schemas = new SchemaReader({
            components: { schemas: { Name: { type: 'string' } } },
        });
        const nullable = { anyOf: [{ $ref: '#/components/schemas/Name' }, { type: 'null' }] };
        expect(schemas.scalar(nullable)?.type).toBe('string');
    });
});

describe('a schema with parts', () => {
    const schemas = new SchemaReader({
        components: {
            schemas: {
                Base: {
                    type: 'object',
                    required: ['id'],
                    properties: { id: { type: 'integer', readOnly: true } },
                },
                Pet: {
                    allOf: [
                        { $ref: '#/components/schemas/Base' },
                        { required: ['name'], properties: { name: { type: 'string' } } },
                    ],
                    minProperties: 2,
                },
                Name: { type: 'string', minLength: 2, writeOnly: true },
                Loop: { allOf: [{ $ref: '#/components/schemas/Loop' }] },
            },
        },
    });
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

    test('joins the parts of an allOf', () => {
        const merged = schemas.merged(ref('Pet'));
        expect(merged?.types).toEqual(['object']);
        expect([...(merged?.properties.keys() ?? [])]).toEqual(['id', 'name']);
        expect([...(merged?.required ?? [])]).toEqual(['id', 'name']);
        expect(merged?.keywords['minProperties']).toBe(2);
    });

    test('works out the type when the schema names none', () => {
        expect(new SchemaReader({}).merged({ pattern: '^a$' })?.types).toEqual(['string']);
        expect(new SchemaReader({}).merged({ items: {} })?.types).toEqual(['array']);
        expect(new SchemaReader({}).merged({ maximum: 3 })?.types).toEqual(['number']);
        expect(new SchemaReader({}).merged({})?.types).toEqual([]);
    });

    test('stops at a loop, and at something that is not a schema', () => {
        expect(schemas.merged(ref('Loop'))?.types).toEqual([]);
        expect(schemas.merged(undefined)).toBeUndefined();
    });

    test('an annotation is read beside a reference first, then behind it', () => {
        expect(schemas.annotation(ref('Name'), 'writeOnly')).toBe(true);
        expect(schemas.annotation({ ...ref('Name'), writeOnly: false }, 'writeOnly')).toBe(false);
        expect(schemas.annotation(ref('Name'), 'readOnly')).toBeUndefined();
    });
});
