import { describe, expect, test } from 'bun:test';
import { childRecord, followRef, isRecord, ownValue, resolvePointer, setOwn } from './json.ts';

const DOCUMENT = {
    components: { schemas: { User: { type: 'object' }, 'a/b': { type: 'string' } } },
    list: [{ id: 1 }],
};

describe('resolvePointer', () => {
    test('follows object keys and array indexes', () => {
        expect(resolvePointer(DOCUMENT, '#/components/schemas/User')).toEqual({ type: 'object' });
        expect(resolvePointer(DOCUMENT, '#/list/0')).toEqual({ id: 1 });
    });

    test('decodes escaped slashes in keys', () => {
        expect(resolvePointer(DOCUMENT, '#/components/schemas/a~1b')).toEqual({ type: 'string' });
    });

    test('returns undefined for external or unresolvable pointers', () => {
        expect(resolvePointer(DOCUMENT, 'other.json#/x')).toBeUndefined();
        expect(resolvePointer(DOCUMENT, '#/components/schemas/User/type/deeper')).toBeUndefined();
    });
});

describe('resolvePointer with hostile pointers', () => {
    test('never reaches the prototype chain', () => {
        expect(resolvePointer(DOCUMENT, '#/__proto__')).toBeUndefined();
        expect(resolvePointer(DOCUMENT, '#/components/__proto__/x')).toBeUndefined();
        expect(resolvePointer(DOCUMENT, '#/constructor')).toBeUndefined();
        expect(resolvePointer(DOCUMENT, '#/list/length')).toBeUndefined();
        expect(resolvePointer(DOCUMENT, '#/list/__proto__')).toBeUndefined();
    });

    test('returns undefined for malformed escapes', () => {
        expect(resolvePointer(DOCUMENT, '#/components/%E0%A4%A')).toBeUndefined();
    });

    test('still resolves legitimate names such as constructor', () => {
        const document = { components: { schemas: { constructor: { type: 'string' } } } };
        expect(resolvePointer(document, '#/components/schemas/constructor')).toEqual({
            type: 'string',
        });
    });

    test('followRef cannot be used to write to Object.prototype', () => {
        const target = followRef(DOCUMENT, { $ref: '#/__proto__' });
        expect(target).toEqual({ $ref: '#/__proto__' });
        expect(Object.hasOwn(Object.prototype, 'required')).toBe(false);
    });
});

describe('followRef', () => {
    test('replaces a local $ref by its target', () => {
        expect(followRef(DOCUMENT, { $ref: '#/components/schemas/User' })).toEqual({
            type: 'object',
        });
    });

    test('keeps a node without a $ref, or with an unresolvable one', () => {
        expect(followRef(DOCUMENT, 'plain')).toBe('plain');
        const dangling = { $ref: '#/missing' };
        expect(followRef(DOCUMENT, dangling)).toBe(dangling);
    });
});

describe('record helpers', () => {
    test('isRecord rejects arrays and null', () => {
        expect(isRecord({})).toBe(true);
        expect(isRecord([])).toBe(false);
        expect(isRecord(null)).toBe(false);
    });

    test('childRecord returns only object children', () => {
        expect(childRecord({ a: { b: 1 }, c: 2 }, 'a')).toEqual({ b: 1 });
        expect(childRecord({ c: 2 }, 'c')).toBeUndefined();
    });

    test('childRecord and ownValue ignore inherited properties', () => {
        expect(childRecord({}, '__proto__')).toBeUndefined();
        expect(ownValue({}, 'constructor')).toBeUndefined();
        expect(ownValue({ constructor: 1 }, 'constructor')).toBe(1);
    });

    test('setOwn stores __proto__ as data without changing the prototype', () => {
        const target: Record<string, unknown> = {};
        setOwn(target, '__proto__', { polluted: true });
        expect(Object.getPrototypeOf(target)).toBe(Object.prototype);
        expect(Object.hasOwn(target, '__proto__')).toBe(true);
        expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    });
});
