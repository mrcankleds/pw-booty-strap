import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { test as playwrightTest } from '@playwright/test';
import { TestData } from './TestData.ts';

const DATA = new TestData(
    {
        slug: 'shop',
        operations: {},
        endpoints: {
            '/toys': { methods: {}, list: { query: ['name'] } },
            '/games': { methods: {}, list: { key: 'data', query: ['name'] } },
        },
    },
    {},
);
const BALL = { id: 1, name: 'Ball', sold: false };
const KITE = { id: 2, name: 'Kite', sold: false };

beforeEach(() => {
    spyOn(playwrightTest, 'info').mockReturnValue({
        skip: () => undefined,
    } as unknown as ReturnType<typeof playwrightTest.info>);
});
afterEach(() => {
    mock.restore();
});

describe('the value to filter a list by', () => {
    test('is that of the record, when another record has another one', () => {
        expect(DATA.filterValue('/toys', 'name', BALL, [BALL, KITE])).toBe('Ball');
        expect(DATA.filterValue('/toys', 'sold', BALL, [{ ...KITE, sold: true }])).toBe(false);
        expect(DATA.filterValue('/games', 'name', BALL, { data: [KITE] })).toBe('Ball');
    });

    test('skips the test when the filter could not leave any record out', () => {
        const reason = 'GET /toys shows no record with another `sold`';
        for (const everything of [[], [BALL], [BALL, KITE], [BALL, { id: 3 }]]) {
            expect(() => DATA.filterValue('/toys', 'sold', BALL, everything)).toThrow(reason);
        }
    });

    test.each([undefined, null, ''])('skips the test when it is %p', (name) => {
        expect(() => DATA.filterValue('/toys', 'name', { name }, [KITE])).toThrow(
            'The record has no `name`',
        );
    });
});

describe('the values in a list', () => {
    test('are each given once, also when a record has none', () => {
        expect(DATA.listedValues('/toys', 'sold', [BALL, KITE])).toEqual([false]);
        expect(DATA.listedValues('/toys', 'name', [BALL, KITE, {}])).toEqual([
            'Ball',
            'Kite',
            undefined,
        ]);
        expect(DATA.listedValues('/games', 'name', { data: [] })).toEqual([]);
    });

    test('count as the text that they contain, whatever its capitals', () => {
        const toys = [BALL, { name: 'Red ball' }, KITE];
        expect(DATA.listedValues('/toys', 'name', toys, { containing: 'Ball' })).toEqual([
            'Ball',
            'Kite',
        ]);
    });

    test('need a list', () => {
        expect(() => DATA.listedValues('/games', 'name', [BALL])).toThrow('a list in `data`');
    });
});
