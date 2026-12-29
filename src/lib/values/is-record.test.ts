import { describe, expect, test } from 'bun:test';
import { isRecord } from './is-record.ts';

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
