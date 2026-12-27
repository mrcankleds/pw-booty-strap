import { describe, expect, test } from 'bun:test';
import { isRecord, resolvePointer, type TJsonObject } from './json.ts';
import { mergeSpecs } from './merge-specs.ts';

/** Builds a minimal 3.0 document with the given schemas. */
function document(schemas: TJsonObject): TJsonObject {
    return {
        openapi: '3.0.3',
        info: { title: 'T', version: '1' },
        paths: {},
        components: { schemas },
    };
}

/** Reads the merged schema map. */
function schemasOf(merged: TJsonObject): TJsonObject {
    const components = merged['components'];
    const schemas = isRecord(components) ? components['schemas'] : undefined;
    return isRecord(schemas) ? schemas : {};
}

describe('mergeSpecs with names from untrusted documents', () => {
    test('accepts a schema called constructor in a later file', () => {
        const merged = mergeSpecs(
            [document({ A: {} }), document({ constructor: { type: 'string' } })],
            ['a.json', 'b.json'],
        );
        expect(Object.hasOwn(schemasOf(merged), 'constructor')).toBe(true);
    });

    test('still rejects a real duplicate', () => {
        expect(() =>
            mergeSpecs(
                [document({ constructor: {} }), document({ constructor: {} })],
                ['a.json', 'b.json'],
            ),
        ).toThrow('defined twice');
    });

    test('keeps a __proto__ entry as data instead of changing the prototype', () => {
        const hostile: TJsonObject = JSON.parse(
            '{"openapi":"3.0.3","info":{"title":"T","version":"1"},"paths":{},"components":{"schemas":{"__proto__":{"polluted":true}}}}',
        ) as TJsonObject;
        const merged = mergeSpecs([document({}), hostile], ['a.json', 'b.json']);
        const schemas = schemasOf(merged);
        expect(Object.getPrototypeOf(schemas)).toBe(Object.prototype);
        expect(Object.hasOwn(schemas, '__proto__')).toBe(true);
        expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    });
});

describe('mergeSpecs with shared definitions in a later file', () => {
    test.each(['parameters', 'responses'])('keeps the Swagger 2.0 %s', (section) => {
        const swagger = { swagger: '2.0', info: { title: 'T', version: '1' }, paths: {} };
        const merged = mergeSpecs(
            [swagger, { ...swagger, [section]: { shared: { description: 'kept' } } }],
            ['a.json', 'b.json'],
        );
        expect(resolvePointer(merged, `#/${section}/shared/description`)).toBe('kept');
    });

    test.each(['pathItems', 'examples', 'links', 'callbacks', 'mediaTypes'])(
        'keeps the OpenAPI components.%s',
        (section) => {
            const later = {
                ...document({}),
                components: { [section]: { shared: { description: 'kept' } } },
            };
            const merged = mergeSpecs([document({}), later], ['a.json', 'b.json']);
            expect(resolvePointer(merged, `#/components/${section}/shared/description`)).toBe(
                'kept',
            );
        },
    );
});
