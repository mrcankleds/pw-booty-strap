import { describe, expect, test } from 'bun:test';
import { importPath, keyOf, literal } from './source-text.ts';

describe('literal', () => {
    test('writes strings, numbers, booleans and null', () => {
        expect(literal("it's")).toBe("'it\\'s'");
        expect(literal(3)).toBe('3');
        expect(literal(true)).toBe('true');
        expect(literal(null)).toBe('null');
    });

    test('writes nested arrays', () => {
        expect(literal([['A'], []])).toBe("[['A'], []]");
    });

    test('writes plain objects, quoting keys that are not identifiers', () => {
        expect(literal({})).toBe('{}');
        expect(literal({ name: 'x', 'content-type': ['a', 1] })).toBe(
            "{ name: 'x', 'content-type': ['a', 1] }",
        );
    });
});

describe('keyOf', () => {
    test('leaves identifiers bare and quotes anything else', () => {
        expect(keyOf('_id$2')).toBe('_id$2');
        expect(keyOf('2fa')).toBe("'2fa'");
    });
});

describe('importPath', () => {
    test('leads to the compiled file, and always starts with a dot', () => {
        expect(importPath('/p/tests/generated/ui', '/p/tests/pages/index.ts')).toBe(
            '../../pages/index.js',
        );
        expect(importPath('/p/tests', '/p/tests/data.mts')).toBe('./data.mjs');
    });
});
