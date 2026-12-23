import { describe, expect, test } from 'bun:test';
import { rejectionOf } from './rejection-of.ts';

describe('rejectionOf', () => {
    test('returns the message of an error', async () => {
        expect(await rejectionOf(Promise.reject(new Error('nope')))).toBe('nope');
    });

    test('stringifies other rejections', async () => {
        expect(await rejectionOf(Promise.reject(new TypeError('x')))).toBe('x');
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the point is a non-Error rejection
        expect(await rejectionOf(Promise.reject('plain'))).toBe('plain');
    });

    test('fails when the promise resolves', async () => {
        expect(await rejectionOf(rejectionOf(Promise.resolve(1)))).toContain(
            'Expected the promise to reject',
        );
    });
});
