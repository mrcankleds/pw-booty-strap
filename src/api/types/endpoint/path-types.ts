// The paths that `endpoint()` opens, and the operations at each.

import type { TOperationTypes } from '../operation-types.ts';
import type { IEndpoint, IEndpointForms, TEndpointMap } from './endpoint-types.ts';

/**
 * The operation id under one key of an endpoint's forms, or `never` when it is absent.
 *
 * @typeParam TForms - The forms of one method.
 * @typeParam TKey - `collection` or `item`.
 *
 * @public
 */
export type TFormId<TForms, TKey extends keyof IEndpointForms> =
    TForms extends Readonly<Record<TKey, infer TId>> ? TId : never;

/**
 * The path of an operation, or `never` when it is not known at compile time.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TId - The operation id.
 *
 * @public
 */
export type TPathOfOperation<
    TOperations extends TOperationTypes<keyof TOperations>,
    TId,
> = TId extends keyof TOperations
    ? string extends TOperations[TId]['request']['url']
        ? never
        : TOperations[TId]['request']['url']
    : never;

/**
 * The part of an endpoint that works on the items at one path, or `never` when the endpoint has no
 * such items.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoint - The endpoint.
 * @typeParam TPath - The path of the items, such as `/users/{id}`.
 *
 * @public
 */
export type TItemEndpoint<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoint extends IEndpoint<keyof TOperations>,
    TPath,
> =
    TPath extends TItemPath<TOperations, TEndpoint>
        ? {
              /** The operations on an item, by HTTP method. */
              readonly methods: {
                  readonly [
                      TMethod in keyof TEndpoint['methods'] as TPath extends TPathOfOperation<
                          TOperations,
                          TFormId<TEndpoint['methods'][TMethod], 'item'>
                      >
                          ? TMethod
                          : never
                  ]: {
                      /** The operation on one item. */
                      readonly item: TFormId<TEndpoint['methods'][TMethod], 'item'>;
                  };
              };
          }
        : never;

/**
 * The paths of an endpoint's items, such as `/users/{id}` for the endpoint `/users`.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoint - The endpoint.
 *
 * @public
 */
export type TItemPath<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoint extends IEndpoint<keyof TOperations>,
> = {
    [TMethod in keyof TEndpoint['methods']]: TPathOfOperation<
        TOperations,
        TFormId<TEndpoint['methods'][TMethod], 'item'>
    >;
}[keyof TEndpoint['methods']];

/**
 * Every path that `endpoint()` opens: the endpoints of the API, and the paths of their items.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 *
 * @public
 */
export type TEndpointPath<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>,
> =
    | Extract<keyof TEndpoints, string>
    | { [TPath in keyof TEndpoints]: TItemPath<TOperations, TEndpoints[TPath]> }[keyof TEndpoints];

/**
 * The endpoint at a path. The path of an item gives only the methods that work on an item.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TEndpoints - The API's endpoints, by path.
 * @typeParam TPath - A path from {@link TEndpointPath}.
 *
 * @public
 */
export type TEndpointAt<
    TOperations extends TOperationTypes<keyof TOperations>,
    TEndpoints extends TEndpointMap<keyof TEndpoints, keyof TOperations>,
    TPath,
> = TPath extends keyof TEndpoints
    ? TEndpoints[TPath]
    : {
          [TParent in keyof TEndpoints]: TItemEndpoint<TOperations, TEndpoints[TParent], TPath>;
      }[keyof TEndpoints];
