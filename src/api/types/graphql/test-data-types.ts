// The types of `test-data.ts` for a GraphQL API.

import type { TTag } from '../../../tags.ts';
import type { TApiReference, TDefinitionOf } from '../definition-types.ts';
import type { TDeepPartial } from '../operation-types.ts';
import type { ITestDataFixtures, TIdentityNameOf } from '../test-data-types.ts';
import type { IGraphqlMeta } from './client-types.ts';
import type { IGraphqlObject, TGraphqlArgs } from './schema-types.ts';

/**
 * What a function that makes arguments receives.
 *
 * @public
 */
export interface IGraphqlArgsFixtures extends ITestDataFixtures {
    /**
     * Has something done after the test, such as deleting what the function created.
     *
     * @param job - What to do.
     */
    readonly after: (job: () => unknown) => void;
}

/**
 * What `test-data.ts` can say about one query.
 *
 * @typeParam TField - The query.
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export interface IGraphqlQueryData<TField, TName extends string> {
    /** Arguments for the tests. They replace those that were made up from the schema. */
    readonly args?:
        | TDeepPartial<TGraphqlArgs<TField>>
        | ((
              fixtures: IGraphqlArgsFixtures,
          ) => TDeepPartial<TGraphqlArgs<TField>> | Promise<TDeepPartial<TGraphqlArgs<TField>>>);
    /**
     * Who may use it. Generated tests check that everybody you name can, and that every other identity
     * is refused, and so is somebody without a sign-in. Without it, none of that is tested, because a
     * GraphQL schema does not say who may do what.
     */
    readonly permissions?: readonly TName[];
    /** Tags to add to its generated tests, such as those of your own `tests/tags.ts`. */
    readonly tags?: readonly TTag[];
    /** Tests to skip, as their full title and the reason. */
    readonly skip?: Readonly<Record<string, string>>;
}

/**
 * What `undo` receives, to take back what a mutation did.
 *
 * @public
 */
export interface IGraphqlUndo extends ITestDataFixtures {
    /** The identifier in the answer. Reading it throws when the answer has none. */
    readonly id: string;
    /** The whole answer of the mutation, with the fields that the generated test asks for. */
    readonly answer: unknown;
}

/**
 * What `test-data.ts` can say about one mutation.
 *
 * @typeParam TField - The mutation.
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export interface IGraphqlMutationData<TField, TName extends string>
    extends IGraphqlQueryData<TField, TName> {
    /**
     * Takes back what the mutation did, usually with the one that deletes what it created. A schema
     * does not say which that is, so the tests that run a mutation are skipped without this. Use
     * `false` when there is nothing to take back.
     *
     * @example
     * ```ts
     * createReview: { undo: async ({ api, id }) => api.reviews.mutation.deleteReview({ id }) },
     * // Make what it deletes in `args`.
     * deleteReview: { args: async ({ api }) => makeReview(api), undo: false },
     * ```
     */
    readonly undo?: false | ((created: IGraphqlUndo) => unknown);
    /**
     * Runs the tests of the mutation although nothing takes back what it did.
     *
     * @defaultValue What the config says, which is `false` unless you set it.
     */
    readonly allowPermanent?: boolean;
}

/**
 * The schema of the GraphQL API that a {@link TApiReference} names.
 *
 * @typeParam TApi - A slug or a definition.
 *
 * @public
 */
export type TGraphqlSchemaOf<TApi extends TApiReference> =
    TDefinitionOf<TApi> extends {
        /** The schema. */
        readonly graphql: IGraphqlMeta<infer TSchema>;
    }
        ? TSchema
        : never;

/**
 * The values that the generated tests of a GraphQL API use instead of those made up from its schema.
 * The type of `TEST_DATA` in `test-data.ts`.
 *
 * @example
 * ```ts
 * export const TEST_DATA: IGraphqlTestData<'reviews', typeof test> = {
 *     query: { review: { args: { id: '1' } } },
 *     mutation: {
 *         createReview: {
 *             permissions: ['admin'],
 *             undo: async ({ api, id }) => api.reviews.mutation.deleteReview({ id }),
 *         },
 *     },
 * };
 * ```
 *
 * @typeParam TApi - The API's name in `playwright.config.ts`, or its definition.
 * @typeParam TTest - The type of the generated `test`, which gives `permissions` its names.
 *
 * @public
 */
export interface IGraphqlTestData<TApi extends TApiReference, TTest = unknown> {
    /** Your values for the queries, by name. */
    readonly query?: TGraphqlSchemaOf<TApi>['query'] extends infer TType extends IGraphqlObject
        ? {
              readonly [TName in keyof TType['fields']]?: IGraphqlQueryData<
                  TType['fields'][TName],
                  TIdentityNameOf<TTest>
              >;
          }
        : never;
    /** Your values for the mutations, by name. */
    readonly mutation?: TGraphqlSchemaOf<TApi>['mutation'] extends infer TType
        ? TType extends IGraphqlObject
            ? {
                  readonly [TName in keyof TType['fields']]?: IGraphqlMutationData<
                      TType['fields'][TName],
                      TIdentityNameOf<TTest>
                  >;
              }
            : never
        : never;
}
