import { expect, test } from 'bun:test';
import { capitalised } from './capitalised.ts';

test.each([
    ['getUserById', 'GetUserById'],
    ['über', 'Über'],
    ['', ''],
])('writes %j as %j', (text, expected) => {
    expect(capitalised(text)).toBe(expected);
});
