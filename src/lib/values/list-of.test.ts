import { expect, test } from 'bun:test';
import { listOf } from './list-of.ts';

test('leaves out what is undefined, null or false, and keeps the order', () => {
    expect(listOf('a', undefined, 'b', null, false, 'c')).toEqual(['a', 'b', 'c']);
});

test('adds each item of an array, and nothing for an empty one', () => {
    expect(listOf('a', ['b', 'c'], [], 'd')).toEqual(['a', 'b', 'c', 'd']);
});

test('keeps an empty text and a zero, which are values', () => {
    expect(listOf<number | string>('', 0)).toEqual(['', 0]);
});
