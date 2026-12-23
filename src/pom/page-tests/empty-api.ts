// Empties the list that a page asks its API for, to see what the page shows its visitor then.

import type { APIResponse, Page, Route } from '@playwright/test';
import type { IEndpointList } from '../../api/types/index.ts';
import { isRecord, isUnknownArray } from '../../lib/is-record.ts';
import { routeReads } from './failing-api.ts';

/** The words in the name of a field that counts the items of a list. */
const COUNTING_WORDS: ReadonlySet<string> = new Set(['count', 'total', 'totals']);

/**
 * What became of the requests of a page.
 *
 * @internal
 */
export interface IEmptiedRequests {
    /** Whether the page asked for the list. */
    readonly wasCalled: boolean;
    /** Whether an answer had a list to empty. */
    readonly wasEmptied: boolean;
    /** Whether every list was empty already. */
    readonly wasEmptyBefore: boolean;
}

/**
 * Whether a field counts something, such as `total`, `totalCount` or `item_count`.
 *
 * @param name - The name of the field.
 * @returns `true` when one of its words says so. `discount` and `accountId` do not.
 */
function isCount(name: string): boolean {
    const words = name.replaceAll(/([a-z\d])([A-Z])/gu, '$1 $2').toLowerCase();
    return words.split(/[^a-z\d]+/u).some((word) => COUNTING_WORDS.has(word));
}

/**
 * Sets the totals in an answer to zero, also those in an object such as `meta`.
 *
 * @param fields - The fields of the answer.
 * @returns The fields, with a zero for each total.
 */
function withoutTotals(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(fields).map(([name, value]) => {
            if (typeof value === 'number' && isCount(name)) {
                return [name, 0];
            }
            return [name, isRecord(value) ? withoutTotals(value) : value];
        }),
    );
}

/**
 * Takes the items out of an answer.
 *
 * @param body - The answer.
 * @param key - The property that holds the items, when the answer is not the list itself.
 * @returns The answer without them and how many there were, or `undefined` when it has no list.
 *
 * @internal
 */
export function withoutItems(
    body: unknown,
    key: string | undefined,
): { readonly body: unknown; readonly count: number } | undefined {
    if (key === undefined) {
        return isUnknownArray(body) ? { body: [], count: body.length } : undefined;
    }
    const items = isRecord(body) ? body[key] : undefined;
    return isRecord(body) && isUnknownArray(items)
        ? { body: { ...withoutTotals(body), [key]: [] }, count: items.length }
        : undefined;
}

/**
 * Reads the list in an answer.
 *
 * @param response - The answer.
 * @param key - The property that holds the items.
 * @returns What {@link withoutItems} gives, or `undefined` when the API refused or sent no JSON.
 */
async function emptied(
    response: APIResponse,
    key: string | undefined,
): Promise<ReturnType<typeof withoutItems>> {
    if (!response.ok()) {
        return undefined;
    }
    const body: unknown = await response.json().catch(() => undefined);
    return withoutItems(body, key);
}

/**
 * Lets every `GET` that the page's scripts send to an endpoint through, and empties the list in the
 * answer. The rest of the answer stays as it is.
 *
 * @param page - The browser page.
 * @param endpoint - The endpoint.
 * @param list - Where its answer holds the items.
 * @returns A function that waits for the answers, and tells what became of them.
 *
 * @internal
 */
export async function emptyListsOf(
    page: Page,
    endpoint: string,
    list: IEndpointList,
): Promise<() => Promise<IEmptiedRequests>> {
    const answers: Promise<number | undefined>[] = [];
    /**
     * Answers one request.
     *
     * @param route - The request.
     * @returns How many items its list had, or `undefined` without a list.
     */
    const answer = async (route: Route): Promise<number | undefined> => {
        const response = await route.fetch();
        const found = await emptied(response, list.key);
        await route.fulfill(found === undefined ? { response } : { response, json: found.body });
        return found?.count;
    };
    await routeReads(page, endpoint, async (route) => {
        const count = answer(route).catch(() => {
            // The page has moved on, or the API cannot be reached: then there is no list.
            return undefined;
        });
        answers.push(count);
        await count;
    });
    return async () => {
        const counts = (await Promise.all(answers)).filter((count) => count !== undefined);
        return {
            wasCalled: answers.length > 0,
            wasEmptied: counts.length > 0,
            wasEmptyBefore: counts.length > 0 && counts.every((count) => count === 0),
        };
    };
}
