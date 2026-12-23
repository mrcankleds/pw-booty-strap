import { describe, expect, test } from 'bun:test';
import {
    annotationOf,
    arrayItems,
    isObjectSchema,
    mergedSchema,
    propertiesOf,
    scalarOf,
} from './schemas.ts';

describe('a nullable schema that refers to itself', () => {
    const node = { $ref: '#/components/schemas/Loop' };
    const loop = (key: string) => ({
        components: { schemas: { Loop: { [key]: [node, { type: 'null' }] } } },
    });

    test.each(['anyOf', 'oneOf'])(
        'describes nothing, instead of recursing for ever (%s)',
        (key) => {
            const document = loop(key);
            expect(propertiesOf(document, node).size).toBe(0);
            expect(isObjectSchema(document, node)).toBe(false);
            expect(arrayItems(document, node)).toBeUndefined();
            expect(scalarOf(document, node)).toBeUndefined();
        },
    );

    test('is still read through when it is not a loop', () => {
        const document = { components: { schemas: { Name: { type: 'string' } } } };
        const nullable = { anyOf: [{ $ref: '#/components/schemas/Name' }, { type: 'null' }] };
        expect(scalarOf(document, nullable)?.type).toBe('string');
    });
});

describe('mergedSchema', () => {
    const document = {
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
    };
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

    test('joins the parts of an allOf', () => {
        const merged = mergedSchema(document, ref('Pet'));
        expect(merged?.types).toEqual(['object']);
        expect([...(merged?.properties.keys() ?? [])]).toEqual(['id', 'name']);
        expect([...(merged?.required ?? [])]).toEqual(['id', 'name']);
        expect(merged?.keywords['minProperties']).toBe(2);
    });

    test('works out the type when the schema names none', () => {
        expect(mergedSchema({}, { pattern: '^a$' })?.types).toEqual(['string']);
        expect(mergedSchema({}, { items: {} })?.types).toEqual(['array']);
        expect(mergedSchema({}, { maximum: 3 })?.types).toEqual(['number']);
        expect(mergedSchema({}, {})?.types).toEqual([]);
    });

    test('stops at a loop, and at something that is not a schema', () => {
        expect(mergedSchema(document, ref('Loop'))?.types).toEqual([]);
        expect(mergedSchema(document, undefined)).toBeUndefined();
    });

    test('annotationOf reads beside a reference first, then behind it', () => {
        expect(annotationOf(document, ref('Name'), 'writeOnly')).toBe(true);
        expect(annotationOf(document, { ...ref('Name'), writeOnly: false }, 'writeOnly')).toBe(
            false,
        );
        expect(annotationOf(document, ref('Name'), 'readOnly')).toBeUndefined();
    });
});
