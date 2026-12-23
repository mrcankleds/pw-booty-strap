// The `filterBy` member of an endpoint client.

import type { IOperationRequest } from '../operation-types.ts';
import type { TEndpointOptions, TIdentifierArgs, TOptionsArgs } from './argument-types.ts';
import type { TFilterMode } from './endpoint-types.ts';

/**
 * What `filterBy` can match one field against: its value, or some of the fields of a nested object.
 *
 * @typeParam TValue - The type of the field.
 *
 * @public
 */
export type TFilterValue<TValue> = TValue extends object
    ? TFilterCriteria<TValue>
    : Exclude<TValue, undefined>;

/**
 * The criteria of `filterBy`: any fields of an item, with the values they must equal.
 *
 * @remarks
 * Fields that hold a list are left out, because "contains" and "equals" would both be reasonable
 * readings. Filter those with `Array.prototype.filter` on the result of `get()`.
 *
 * @typeParam TItem - The type of an item.
 *
 * @public
 */
export type TFilterCriteria<TItem> = {
    readonly [
        TKey in keyof TItem as Exclude<TItem[TKey], null | undefined> extends readonly unknown[]
            ? never
            : TKey
    ]?: TFilterValue<TItem[TKey]>;
};

/**
 * The type of an item in a list response.
 *
 * @typeParam TResponse - The response body of the endpoint's `GET`.
 * @typeParam TList - The endpoint's `list` description.
 *
 * @public
 */
export type TItemOf<TResponse, TList> = TList extends {
    /** The property that holds the items. */
    readonly key: infer TKey;
}
    ? TResponse extends unknown
        ? TKey extends keyof TResponse
            ? TArrayItem<TResponse[TKey]>
            : never
        : never
    : TArrayItem<TResponse>;

/**
 * The item type of the array members of a union.
 *
 * @typeParam T - An array type, possibly in a union with others.
 *
 * @public
 */
export type TArrayItem<T> = T extends readonly (infer TItem)[] ? TItem : never;

/**
 * The `filterBy` member of an endpoint client.
 *
 * @typeParam TRequest - The request type of the endpoint's `GET`.
 * @typeParam TItem - The type of an item.
 * @typeParam TCriteria - What the items are matched against.
 * @typeParam TOptions - The options that `filterBy` takes last.
 *
 * @public
 */
export interface IFilterable<
    TRequest extends IOperationRequest,
    TItem,
    TCriteria,
    TOptions extends object,
> {
    /**
     * Lists the items that match every criterion.
     *
     * @remarks
     * It makes one request, so on an API that returns its list in pages it sees one page. Choose
     * the page with `query` in the options.
     *
     * The arguments are the identifiers that the path needs, if any, the criteria, and the options.
     *
     * @returns The matching items, in the order that the API returned them.
     * @throws A `TypeError` when a criterion is `undefined`, and whatever the request rejects with.
     */
    readonly filterBy: (
        ...args: [
            ...TIdentifierArgs<TRequest>,
            criteria: TCriteria,
            ...options: TOptionsArgs<TOptions>,
        ]
    ) => Promise<TItem[]>;
}

/**
 * The `filterBy` member for one filter mode, or `unknown` (which adds nothing) when the mode has
 * nothing to filter on or is not known at compile time.
 *
 * @typeParam TRequest - The request type of the endpoint's `GET`.
 * @typeParam TItem - The type of an item.
 * @typeParam TMode - The filter mode.
 *
 * @public
 */
export type TFilterMember<TRequest extends IOperationRequest, TItem, TMode extends TFilterMode> = [
    TMode,
] extends ['query']
    ? TEndpointOptions<TRequest> extends {
          /** The query parameters. */
          readonly query?: infer TQuery;
      }
        ? unknown extends TQuery
            ? unknown
            : IFilterable<
                  TRequest,
                  TItem,
                  Exclude<TQuery, undefined>,
                  Omit<TEndpointOptions<TRequest>, 'query'>
              >
        : unknown
    : [TMode] extends ['auto'] | ['local']
      ? IFilterable<TRequest, TItem, TFilterCriteria<TItem>, TEndpointOptions<TRequest>>
      : unknown;
