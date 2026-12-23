import { describe, expect, test } from 'bun:test';
import type { Page, Route } from '@playwright/test';
import { emptyListsOf, withoutItems } from './empty-api.ts';

describe('withoutItems', () => {
    test('empties an answer that is the list itself', () => {
        expect(withoutItems([1, 2], undefined)).toEqual({ body: [], count: 2 });
    });

    test('empties the list in an answer, and sets the totals beside it to zero', () => {
        const body = {
            data: [1, 2],
            total: 2,
            itemCount: 2,
            meta: { total_count: 2, page: 1 },
            total_text: 'two',
        };
        expect(withoutItems(body, 'data')).toEqual({
            count: 2,
            body: {
                data: [],
                total: 0,
                itemCount: 0,
                meta: { total_count: 0, page: 1 },
                total_text: 'two',
            },
        });
    });

    test('leaves numbers alone that only look like a total', () => {
        const body = { data: [1], discount: 5, accountId: 7, totality: 1 };
        expect(withoutItems(body, 'data')?.body).toEqual({ ...body, data: [] });
    });

    test.each([
        [{ data: [] }, undefined],
        [[1], 'data'],
        [{ data: 'none' }, 'data'],
        [undefined, undefined],
    ])('finds no list in %p', (body, key) => {
        expect(withoutItems(body, key)).toBeUndefined();
    });
});

/** Sends one request through what `emptyListsOf` puts in front of a page. */
async function send(fetched: () => Promise<unknown>): Promise<{
    readonly sent: unknown[];
    readonly outcome: unknown;
}> {
    let handle: (route: Route) => Promise<void> = async () => Promise.resolve();
    const page = {
        route: async (_matcher: unknown, handler: typeof handle) => {
            handle = handler;
            return Promise.resolve();
        },
    } as unknown as Page;
    const sent: unknown[] = [];
    const outcome = await emptyListsOf(page, '/users', { query: [] });
    await handle({
        request: () => ({ method: () => 'GET', resourceType: () => 'fetch' }),
        fetch: fetched,
        fulfill: async (answer: unknown) => Promise.resolve(sent.push(answer)),
    } as unknown as Route);
    return { sent, outcome: await outcome() };
}

const answer = (ok: boolean, body: unknown) => ({
    ok: () => ok,
    json: async () => Promise.resolve(body),
});

describe('emptyListsOf', () => {
    test('keeps the rest of the real answer', async () => {
        const response = answer(true, [1]);
        const { sent, outcome } = await send(async () => Promise.resolve(response));
        expect(sent).toEqual([{ response, json: [] }]);
        expect(outcome).toEqual({ wasCalled: true, wasEmptied: true, wasEmptyBefore: false });
    });

    test('tells when there was nothing to begin with', async () => {
        const { outcome } = await send(async () => Promise.resolve(answer(true, [])));
        expect(outcome).toEqual({ wasCalled: true, wasEmptied: true, wasEmptyBefore: true });
    });

    test('passes on a refusal as it is', async () => {
        const response = answer(false, []);
        const { sent, outcome } = await send(async () => Promise.resolve(response));
        expect(sent).toEqual([{ response }]);
        expect(outcome).toMatchObject({ wasCalled: true, wasEmptied: false });
    });

    test('an API that cannot be reached has no list', async () => {
        const { sent, outcome } = await send(async () => Promise.reject(new Error('refused')));
        expect(sent).toEqual([]);
        expect(outcome).toMatchObject({ wasCalled: true, wasEmptied: false });
    });
});
