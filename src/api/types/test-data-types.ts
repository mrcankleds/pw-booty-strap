// The types of `test-data.ts`, where users give generated API tests their own values.

import type { TestType } from '@playwright/test';
import type { TTag } from '../../tags.ts';
import type { TApiClientOf } from './client-types.ts';
import type { TApiReference, TApiSlug, TEndpointsOf, TOperationsOf } from './definition-types.ts';
import type { TEndpointOptions, TFormId, TIdentifierArgs } from './endpoint/index.ts';
import type { IOperationRequest } from './operation-types.ts';

/**
 * What a function in `test-data.ts` receives.
 *
 * @public
 */
export interface ITestDataFixtures {
    /** The typed clients, as in a test. What they create is deleted after the test too. */
    readonly api: { readonly [TSlug in TApiSlug]: TApiClientOf<TSlug> };
}

/**
 * A value, or a function that makes one for each test.
 *
 * @typeParam TValue - The type of the value.
 *
 * @public
 */
export type TTestValue<TValue> =
    | TValue
    | ((fixtures: ITestDataFixtures) => TValue | Promise<TValue>);

/**
 * The part of a request body that `test-data.ts` may give: any of its fields, or all of a body that
 * is not an object.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TTestBody<TRequest extends IOperationRequest> =
    Exclude<TRequest['body'], undefined> extends infer TBody
        ? TBody extends string | number | boolean | readonly unknown[]
            ? TBody
            : Partial<TBody>
        : never;

/**
 * The only identifier argument of a call, or `never` when it takes none.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TTestIdentifier<TRequest extends IOperationRequest> =
    TIdentifierArgs<TRequest> extends readonly [infer TIdentifier] ? TIdentifier : never;

/**
 * The request type of an operation, by its id.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TId - The operation id.
 *
 * @public
 */
export type TRequestOf<TOperations, TId> = TId extends keyof TOperations
    ? TOperations[TId] extends {
          /** The request type. */
          readonly request: infer TRequest extends IOperationRequest;
      }
        ? TRequest
        : never
    : never;

/**
 * The names of a project's identities, or `never` when it has none.
 *
 * @typeParam TTest - The type of the generated `test`.
 *
 * @public
 */
export type TIdentityNameOf<TTest> =
    TTest extends TestType<infer TFixtures, object>
        ? TFixtures extends {
              /** Who the test runs as. */
              readonly identity: {
                  /** Who API calls run as. */
                  readonly api?: infer TName;
              };
          }
            ? Extract<TName, string>
            : never
        : never;

/**
 * What people can do with an endpoint: `list` its items, `get` one of them, and each other method that
 * it has.
 *
 * @typeParam TEndpoint - The endpoint.
 *
 * @public
 */
export type TPermissionAction<TEndpoint> = TEndpoint extends {
    /** The operations behind each HTTP method. */
    readonly methods: infer TMethods;
}
    ?
          | Extract<keyof TMethods, 'delete' | 'patch' | 'post' | 'put'>
          | (TMethods extends {
                /** The endpoint can be read. */
                readonly get: infer TGet;
            }
                ?
                      | (TGet extends {
                            /** Reads one item. */
                            readonly item: PropertyKey;
                        }
                            ? 'get'
                            : never)
                      | (TGet extends {
                            /** Reads the endpoint's own path. */
                            readonly collection: PropertyKey;
                        }
                            ? THoldsItems<TEndpoint, TMethods, TGet>
                            : never)
                : never)
    : never;

/**
 * What a `GET` on an endpoint's own path does.
 *
 * @typeParam TEndpoint - The endpoint.
 * @typeParam TMethods - The operations behind each HTTP method.
 * @typeParam TGet - The operations behind `GET`.
 *
 * @public
 */
export type THoldsItems<TEndpoint, TMethods, TGet> = TEndpoint extends {
    /** Describes the items that it lists. */
    readonly list: object;
}
    ? 'list'
    : TGet extends {
            /** Reads one item. */
            readonly item: PropertyKey;
        }
      ? 'list'
      : 'post' extends keyof TMethods
        ? 'list'
        : 'get';

/**
 * Who may do what with an endpoint, in a project with identities.
 *
 * @typeParam TEndpoint - The endpoint.
 * @typeParam TName - The names of the identities.
 *
 * @public
 */
export interface IEndpointPermissions<TEndpoint, TName extends string> {
    /**
     * Who may do what. Generated tests check that everybody you name can do it, and that every other
     * identity is refused. An action that you leave out is not tested.
     *
     * @remarks
     * Add `:own` to a name for somebody who may only use the records that they created. The tests of
     * the default API identity are the CRUD tests, so nothing more is tested for it, except that it is
     * refused when you leave it out.
     *
     * @example
     * ```ts
     * '/orders': {
     *     permissions: {
     *         list: ['admin', 'shopper:own'],
     *         get: ['admin', 'shopper:own'],
     *         post: ['admin', 'shopper'],
     *         delete: ['admin'],
     *     },
     * },
     * ```
     */
    readonly permissions?: {
        readonly [TAction in TPermissionAction<TEndpoint>]?: readonly (
            | TName
            | TOwnName<TEndpoint, TAction, TName>
        )[];
    };
}

/**
 * The names that limit somebody to their own records, where people can create some.
 *
 * @typeParam TEndpoint - The endpoint.
 * @typeParam TAction - The action.
 * @typeParam TName - The names of the identities.
 *
 * @public
 */
export type TOwnName<TEndpoint, TAction, TName extends string> = TAction extends 'post'
    ? never
    : TEndpoint extends {
            /** The operations behind each HTTP method. */
            readonly methods: {
                /** The endpoint can create its own items. */
                readonly post: object;
            };
        }
      ? `${TName}:own`
      : never;

/**
 * What `test-data.ts` can say about one endpoint.
 *
 * @typeParam TOperations - The API's operation types.
 * @typeParam TMethods - The operations behind each HTTP method of the endpoint.
 *
 * @public
 */
export type TEndpointTestData<TOperations, TMethods> = {
    /**
     * Fields for the body of this method. They replace those that were made up from the schema.
     * A `PUT` without values of its own takes those of `post`.
     */
    readonly [TMethod in keyof TMethods & ('patch' | 'post' | 'put')]?: TTestValue<
        TTestBody<
            TRequestOf<
                TOperations,
                | TFormId<TMethods[TMethod], 'collection'>
                | (TMethod extends 'post' ? never : TFormId<TMethods[TMethod], 'item'>)
            >
        >
    >;
} & {
    /** Query and header parameters for a method, such as `{ get: { query: { year: 2030 } } }`. */
    readonly options?: {
        readonly [TMethod in keyof TMethods]?: TTestValue<
            Partial<
                TEndpointOptions<
                    TRequestOf<TOperations, TFormId<TMethods[TMethod], 'collection' | 'item'>>
                >
            >
        >;
    };
    /**
     * The identifier of what the endpoint belongs to, such as the user of `/users/{id}/orders`.
     * Without it, the tests create one.
     */
    readonly parent?: TTestValue<
        TTestIdentifier<TRequestOf<TOperations, TFormId<TMethods[keyof TMethods], 'collection'>>>
    >;
    /**
     * The identifier of an item to test with, for an endpoint whose schema has no `POST` to create
     * one. The tests only read it, unless `allowPermanent` is on.
     */
    readonly item?: TMethods extends {
        /** The endpoint can create its own items. */
        readonly post: {
            /** The operation that creates one. */
            readonly collection: PropertyKey;
        };
    }
        ? never
        : TTestValue<
              TTestIdentifier<TRequestOf<TOperations, TFormId<TMethods[keyof TMethods], 'item'>>>
          >;
    /**
     * Runs the tests whose changes clean-up cannot undo, such as a `POST` to an endpoint without a
     * `DELETE`. They are skipped otherwise. To allow it for a whole API or for all of them, set
     * `allowPermanent` in `playwright.config.ts`.
     *
     * @defaultValue What the config says, which is `false` unless you set it.
     */
    readonly allowPermanent?: boolean;
    /** Tags to add to every generated test of the endpoint, such as those of your own `tests/tags.ts`. */
    readonly tags?: readonly TTag[];
    /** Tests to skip, as their full title and the reason. */
    readonly skip?: Readonly<Record<string, string>>;
};

/**
 * The values that generated tests of one API use instead of those made up from its schema, by
 * endpoint. The type of `TEST_DATA` in `test-data.ts`.
 *
 * @example
 * ```ts
 * export const TEST_DATA: TApiTestData<'delivery', typeof test> = {
 *     '/parcels': {
 *         post: async ({ api }) => ({ orderId: (await api.shop.endpoint('/orders').post()).id }),
 *         skip: { 'POST /parcels without postcode is refused': 'Known bug 123' },
 *     },
 *     '/orders': { permissions: { delete: ['admin'] } },
 *     '/emails': { allowPermanent: true, tags: [TAGS.run.slow] },
 * };
 * ```
 *
 * @typeParam TApi - The API's name in `playwright.config.ts`, or its definition.
 * @typeParam TTest - The type of the generated `test`, which gives `permissions` its names.
 *
 * @public
 */
export type TApiTestData<TApi extends TApiReference, TTest = unknown> = {
    readonly [TPath in keyof TEndpointsOf<TApi>]?: TEndpointsOf<TApi>[TPath] extends {
        /** The operations behind each HTTP method. */
        readonly methods: infer TMethods;
    }
        ? TEndpointTestData<TOperationsOf<TApi>, TMethods> &
              ([TIdentityNameOf<TTest>] extends [never]
                  ? object
                  : IEndpointPermissions<TEndpointsOf<TApi>[TPath], TIdentityNameOf<TTest>>)
        : never;
};
