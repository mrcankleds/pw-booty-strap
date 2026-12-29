import { expect, test } from 'bun:test';
import { hasUniqueEnding, uniqueEnding } from './unique-ending.ts';

test('an ending is recognised after a name and in an email address', () => {
    const ending = uniqueEnding();

    expect(ending).toMatch(/^[\da-f]{8}$/u);
    expect(uniqueEnding()).not.toBe(ending);
    expect(hasUniqueEnding(`Oak desk-${ending}`)).toBe(true);
    expect(hasUniqueEnding(`sam-${ending}@example.com`)).toBe(true);
});

test.each(['Oak desk', 'oak-desk', 'desk-1a2b3c4d-old', 12, undefined])(
    '%p has no unique ending',
    (value) => {
        expect(hasUniqueEnding(value)).toBe(false);
    },
);
