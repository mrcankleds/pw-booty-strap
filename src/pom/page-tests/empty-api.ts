// Empties the list that a page asks its API for, to see what the page shows its visitor then.

import type { Page, Route } from '@playwright/test';
import type { IEndpointList } from '../../api/types/index.ts';
import { isRecord, isUnknownArray } from '../../lib/values/index.ts';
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
    /** Whether the API did answer, but never with a list that could be emptied. */
    readonly hadNoList: boolean;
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
 * Lists where an answer holds lists. It does not look inside the items of a list.
 *
 * @param body - The answer.
 * @param path - The properties that lead to it.
 * @returns The properties that lead to each list.
 */
function listPaths(body: unknown, path: readonly string[] = []): readonly (readonly string[])[] {
    if (isUnknownArray(body)) {
        return [path];
    }
    return Object.entries(isRecord(body) ? body : {}).flatMap(([name, value]) =>
        listPaths(value, [...path, name]),
    );
}

/**
 * Finds the list in an answer that no API definition describes.
 *
 * @param body - The answer.
 * @returns The properties that lead to it, none when the answer is the list itself, or `undefined`
 * when there is no list or more than one.
 *
 * @internal
 */
export function onlyListIn(body: unknown): readonly string[] | undefined {
    const paths = listPaths(body);
    return paths.length === 1 ? paths[0] : undefined;
}

/**
 * Takes the items out of an answer.
 *
 * @param body - The answer.
 * @param path - The properties that lead to the items, none when the answer is the list itself.
 * @returns The answer without them and how many there were, or `undefined` when it has no list.
 *
 * @internal
 */
export function withoutItems(
    body: unknown,
    path: readonly string[],
): { readonly body: unknown; readonly count: number } | undefined {
    const [name, ...rest] = path;
    if (name === undefined) {
        return isUnknownArray(body) ? { body: [], count: body.length } : undefined;
    }
    if (!isRecord(body)) {
        return undefined;
    }
    const inner = withoutItems(body[name], rest);
    return inner === undefined
        ? undefined
        : { body: { ...withoutTotals(body), [name]: inner.body }, count: inner.count };
}

/** How many items the list in an answer had. Without a number, the API refused. */
type TItemCount = number | 'no list' | undefined;

/**
 * Answers a request with what the API says, but without the items of its list.
 *
 * @param route - The request.
 * @param list - Where the answer holds the items, or `undefined` to look for them.
 * @returns How many there were.
 */
async function answerWithoutItems(
    route: Route,
    list: IEndpointList | undefined,
): Promise<TItemCount> {
    const response = await route.fetch();
    if (!response.ok()) {
        await route.fulfill({ response });
        return undefined;
    }
    const body: unknown = await response.json().catch(() => undefined);
    const known = list?.key === undefined ? [] : [list.key];
    const path = list === undefined ? onlyListIn(body) : known;
    const found = path === undefined ? undefined : withoutItems(body, path);
    await route.fulfill(found === undefined ? { response } : { response, json: found.body });
    return found?.count ?? 'no list';
}

/**
 * Lets every `GET` that the page's scripts send to an endpoint through, and empties the list in the
 * answer. The rest of the answer stays as it is.
 *
 * @param page - The browser page.
 * @param endpoint - The endpoint.
 * @param list - Where its answer holds the items. Without it, the only list in the answer.
 * @returns A function that waits for the answers, and tells what became of them.
 *
 * @internal
 */
export async function emptyListsOf(
    page: Page,
    endpoint: string,
    list: IEndpointList | undefined,
): Promise<() => Promise<IEmptiedRequests>> {
    const answers: Promise<TItemCount>[] = [];
    await routeReads(page, endpoint, async (route) => {
        const count = answerWithoutItems(route, list).catch(() => {
            // The page has moved on, or the API cannot be reached: then there is no list.
            return undefined;
        });
        answers.push(count);
        await count;
    });
    return async () => {
        const outcomes = await Promise.all(answers);
        const counts = outcomes.filter((count) => typeof count === 'number');
        return {
            wasCalled: answers.length > 0,
            wasEmptied: counts.length > 0,
            wasEmptyBefore: counts.length > 0 && counts.every((count) => count === 0),
            hadNoList: counts.length === 0 && outcomes.includes('no list'),
        };
    };
}
