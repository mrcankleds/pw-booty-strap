// `filterBy`: lists the items of an endpoint that match some criteria.

import { isRecord, isUnknownArray } from '../../../lib/values/index.ts';
import type { IEndpointList, TFilterMode } from '../../types/index.ts';
import { isScalar, type TPositionalCall } from './arguments.ts';

/** Splits criteria into the ones to send and the ones to check on the items that come back. */
type TStrategy = (criteria: Readonly<Record<string, unknown>>) => {
    /** The query parameters to send. */
    readonly query: Readonly<Record<string, unknown>>;
    /** The criteria to check locally. */
    readonly local: Readonly<Record<string, unknown>>;
};

/**
 * Builds the strategy of each filter mode.
 *
 * @remarks
 * `auto` checks what it sent as well, because an API may match loosely, by prefix for example.
 */
const STRATEGIES: Readonly<Record<TFilterMode, (list: IEndpointList) => TStrategy>> = {
    auto: ({ query }) => {
        const sendable = new Set(query);
        return (criteria) => ({
            query: Object.fromEntries(
                Object.entries(criteria).filter(
                    ([name, value]) => sendable.has(name) && isScalar(value),
                ),
            ),
            local: criteria,
        });
    },
    query: () => (criteria) => ({ query: criteria, local: {} }),
    local: () => (criteria) => ({ query: {}, local: criteria }),
};

/**
 * Whether a value equals what a criterion asks for. An object matches when it has every field of
 * the criterion, so that nested criteria can be partial too.
 *
 * @param value - The value from the response.
 * @param wanted - The criterion.
 * @returns Whether it matches.
 */
function matches(value: unknown, wanted: unknown): boolean {
    return isRecord(wanted)
        ? isRecord(value) &&
              Object.entries(wanted).every(
                  ([name, part]) => Object.hasOwn(value, name) && matches(value[name], part),
              )
        : value === wanted;
}

/**
 * Checks criteria before a request is sent.
 *
 * @param criteria - The criteria.
 * @param prefix - The path of the object they are nested in, such as `address.`.
 * @throws A `TypeError` when they are not an object, or one of them is `undefined`.
 */
function assertCriteria(
    criteria: unknown,
    prefix = '',
): asserts criteria is Readonly<Record<string, unknown>> {
    if (!isRecord(criteria)) {
        throw new TypeError("filterBy needs an object of criteria, such as { name: 'Ada' }.");
    }
    for (const [name, value] of Object.entries(criteria)) {
        if (value === undefined) {
            throw new TypeError(
                `filterBy got undefined for "${prefix}${name}". Leave the criterion out to match any value.`,
            );
        }
        if (isRecord(value)) {
            assertCriteria(value, `${prefix}${name}.`);
        }
    }
}

/**
 * Finds the items in the body of a list response.
 *
 * @param body - The validated response body.
 * @param key - The property that holds the items, when the body is a wrapper.
 * @returns The items; none when the property is absent.
 */
function itemsOf(body: unknown, key: string | undefined): readonly unknown[] {
    const items = key === undefined ? body : isRecord(body) ? body[key] : undefined;
    return isUnknownArray(items) ? items : [];
}

/**
 * Builds the `filterBy` of an endpoint. The strategy of the filter mode is chosen here, once.
 *
 * @param list - Where the items are, and which fields the API can filter on.
 * @param mode - The filter mode.
 * @param get - Lists the endpoint.
 * @param hasPath - Whether the endpoint's own path needs an identifier, which then comes first.
 * @returns The `filterBy` call.
 *
 * @internal
 */
export function buildFilter(
    list: IEndpointList,
    mode: TFilterMode,
    get: TPositionalCall,
    hasPath: boolean,
): TPositionalCall {
    const split = STRATEGIES[mode](list);
    return async (...args) => {
        const identifiers = hasPath ? args.slice(0, 1) : [];
        const [criteria, options] = args.slice(identifiers.length);
        assertCriteria(criteria);
        const { query, local } = split(criteria);
        const given = isRecord(options) ? options : {};
        const sent = { ...query, ...(isRecord(given['query']) ? given['query'] : {}) };
        // The request schema of an operation without query parameters rejects even an empty object.
        const body = await get(
            ...identifiers,
            Object.keys(sent).length === 0 ? given : { ...given, query: sent },
        );
        return itemsOf(body, list.key).filter((item) => matches(item, local));
    };
}
