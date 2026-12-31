import { expect, test } from 'bun:test';
import { uniqueName } from './unique-name.ts';

test.each([
    [[], 'user'],
    [['user'], 'user2'],
    [['user', 'user2', 'user4'], 'user3'],
])('with %j taken, the name is %s', (taken: readonly string[], expected) => {
    expect(uniqueName('user', (name) => taken.includes(name))).toBe(expected);
});
