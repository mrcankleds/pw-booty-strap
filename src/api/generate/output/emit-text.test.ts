import { describe, expect, test } from 'bun:test';
import { unionOf } from './emit-text.ts';

describe('unionOf', () => {
    test('writes never, a single name or a union', () => {
        expect(unionOf([])).toBe('never');
        expect(unionOf(['A', 'B'])).toBe("'A' | 'B'");
    });
});
