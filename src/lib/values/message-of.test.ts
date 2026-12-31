import { expect, test } from 'bun:test';
import { messageOf } from './message-of.ts';

test('gives the message of an error, without its name', () => {
    expect(messageOf(new TypeError('No such file'))).toBe('No such file');
});

test.each([
    ['a text', 'a text'],
    [undefined, 'undefined'],
])('writes %p, which is no error, as text', (thrown, expected) => {
    expect(messageOf(thrown)).toBe(expected);
});
