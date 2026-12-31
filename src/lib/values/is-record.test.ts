import { describe, expect, test } from 'bun:test';
import { arrayOf, isRecord } from './is-record.ts';

describe('isRecord', () => {
    test('accepts plain objects', () => {
        expect(isRecord({})).toBe(true);
        expect(isRecord({ a: 1 })).toBe(true);
    });

    test('rejects null, arrays and primitives', () => {
        expect(isRecord(null)).toBe(false);
        expect(isRecord([])).toBe(false);
        expect(isRecord('text')).toBe(false);
        expect(isRecord(undefined)).toBe(false);
    });
});

describe('arrayOf', () => {
    test('gives an array back, and an empty one for anything else', () => {
        expect(arrayOf(['a', undefined])).toEqual(['a', undefined]);
        expect(arrayOf(undefined)).toEqual([]);
        expect(arrayOf('text')).toEqual([]);
        expect(arrayOf({ length: 1 })).toEqual([]);
    });
});
