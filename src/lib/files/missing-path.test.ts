import { describe, expect, test } from 'bun:test';
import { isMissingPathError } from './missing-path.ts';

describe('isMissingPathError', () => {
    test('is true only for an ENOENT error', () => {
        expect(isMissingPathError(Object.assign(new Error('x'), { code: 'ENOENT' }))).toBe(true);
        expect(isMissingPathError({ code: 'ENOENT' })).toBe(true);
        for (const other of [{ code: 'EEXIST' }, new Error('ENOENT'), 'ENOENT', undefined, null]) {
            expect(isMissingPathError(other)).toBe(false);
        }
    });
});
