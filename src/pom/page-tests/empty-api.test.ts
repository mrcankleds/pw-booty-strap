import { describe, expect, test } from 'bun:test';
import type { Page, Route } from '@playwright/test';
import { emptyListsOf, onlyListIn, withoutItems } from './empty-api.ts';

describe('withoutItems', () => {
    test('empties an answer that is the list itself', () => {
        expect(withoutItems([1, 2], [])).toEqual({ body: [], count: 2 });
    });

    test('empties the list in an answer, and sets the totals beside it to zero', () => {
        const body = {
            data: [1, 2],
            total: 2,
            itemCount: 2,
            meta: { total_count: 2, page: 1 },
            total_text: 'two',
        };
        expect(withoutItems(body, ['data'])).toEqual({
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
        expect(withoutItems(body, ['data'])?.body).toEqual({ ...body, data: [] });
    });

    test.each([
        [{ data: [] }, []],
        [[1], ['data']],
        [{ data: 'none' }, ['data']],
        [undefined, []],
    ])('finds no list in %p', (body, path) => {
        expect(withoutItems(body, path)).toBeUndefined();
    });

    test('empties a list deeper down, and the totals around it', () => {
        const body = { total: 1, result: { items: [1], count: 1, page: 1 } };
        expect(withoutItems(body, ['result', 'items'])).toEqual({
            count: 1,
            body: { total: 0, result: { items: [], count: 0, page: 1 } },
        });
    });
});

describe('onlyListIn', () => {
    test.each([
        [[], []],
        [[{ tags: [1] }], []],
        [{ data: [1], meta: { total: 1 } }, ['data']],
        [{ result: { items: [] } }, ['result', 'items']],
    ])('finds the list in %p', (body, path) => {
        expect(onlyListIn(body)).toEqual(path);
    });

    test.each([[{ id: 1 }], [{ data: [], included: [] }], [undefined], ['text']])(
        'finds not exactly one in %p',
        (body) => {
            expect(onlyListIn(body)).toBeUndefined();
        },
    );
});

/** Sends one request through what `emptyListsOf` puts in front of a page. */
async function send(
    fetched: () => Promise<unknown>,
    list?: { query: [] },
): Promise<{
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
    const outcome = await emptyListsOf(page, '/users', list);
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
        expect(outcome).toEqual({
            wasCalled: true,
            wasEmptied: true,
            wasEmptyBefore: false,
            hadNoList: false,
        });
    });

    test('tells when there was nothing to begin with', async () => {
        const { outcome } = await send(async () => Promise.resolve(answer(true, [])));
        expect(outcome).toMatchObject({ wasEmptied: true, wasEmptyBefore: true });
    });

    test('tells when the answer has no list, and passes it on', async () => {
        const response = answer(true, { id: 1 });
        const { sent, outcome } = await send(async () => Promise.resolve(response));
        expect(sent).toEqual([{ response }]);
        expect(outcome).toMatchObject({ wasEmptied: false, hadNoList: true });
    });

    test('looks only where the API definition says when there is one', async () => {
        const { outcome } = await send(async () => Promise.resolve(answer(true, { data: [1] })), {
            query: [],
        });
        expect(outcome).toMatchObject({ hadNoList: true });
    });

    test('passes on a refusal as it is', async () => {
        const response = answer(false, []);
        const { sent, outcome } = await send(async () => Promise.resolve(response));
        expect(sent).toEqual([{ response }]);
        expect(outcome).toMatchObject({ wasCalled: true, wasEmptied: false, hadNoList: false });
    });

    test('an API that cannot be reached has no list', async () => {
        const { sent, outcome } = await send(async () => Promise.reject(new Error('refused')));
        expect(sent).toEqual([]);
        expect(outcome).toMatchObject({ wasCalled: true, wasEmptied: false, hadNoList: false });
    });
});
