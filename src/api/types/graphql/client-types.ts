// The typed client of a GraphQL API, and its definition.

import type { TApiAuth } from '../credential-types.ts';
import type { IApiDefinition } from '../definition-types.ts';
import type { ICallControls } from '../operation-types.ts';
import type {
    IGraphqlObject,
    IGraphqlSchema,
    TGraphqlArgs,
    TGraphqlFieldType,
    TGraphqlNamed,
} from './schema-types.ts';
import type { TGraphqlKnown, TGraphqlResult, TGraphqlSelection } from './selection-types.ts';

/**
 * What the client has to know about a field when it writes a query.
 *
 * @public
 */
export interface IGraphqlFieldMeta {
    /** The type that it gives, when that has fields of its own. */
    readonly type?: string;
    /** The type of each argument as the schema writes it, such as `[ID!]!`. */
    readonly args?: Readonly<Record<string, string>>;
}

/**
 * What the client has to know about a schema when it writes a query.
 *
 * @typeParam TSchema - The types of the schema.
 *
 * @public
 */
export interface IGraphqlMeta<TSchema extends IGraphqlSchema = IGraphqlSchema> {
    /** The name of the type whose fields are the queries. */
    readonly query: string;
    /** The name of the type whose fields are the mutations. */
    readonly mutation?: string;
    /** The fields that take arguments or give a type with fields, by the name of their type. */
    readonly fields: Readonly<Record<string, Readonly<Record<string, IGraphqlFieldMeta>>>>;
    /** The types of the schema. Only the compiler reads it: there is never a value. */
    readonly types?: TSchema;
}

/**
 * The definition of a GraphQL API, which `generate-api` writes. It is an {@link IApiDefinition}
 * without operations, whose base URL is the one address that all requests go to.
 *
 * @typeParam TSlug - The API's slug.
 * @typeParam TSchema - The types of its schema.
 *
 * @public
 */
export interface IGraphqlDefinition<
    TSlug extends string = string,
    TSchema extends IGraphqlSchema = IGraphqlSchema,
> extends IApiDefinition<TSlug> {
    /** The token to send, when there is one. */
    readonly auth: TApiAuth<'token'>;
    /** The schema. */
    readonly graphql: IGraphqlMeta<TSchema>;
}

/**
 * One error in the answer of a GraphQL API.
 *
 * @public
 */
export interface IGraphqlErrorDetails {
    /** What went wrong. It can quote the values that were sent. */
    readonly message: string;
    /** The kind of error, from `extensions.code`, which most servers send. */
    readonly code: string | undefined;
    /** Where in the answer it went wrong, such as `['orders', 0, 'total']`. */
    readonly path: readonly (string | number)[];
    /** Everything else that the server says about it. */
    readonly extensions: Readonly<Record<string, unknown>>;
}

/**
 * What a GraphQL API answered, whether or not it worked.
 *
 * @public
 */
export interface IGraphqlAnswer {
    /** The HTTP status, which is often `200` when something went wrong too. */
    readonly status: number;
    /** The response headers. */
    readonly headers: Headers;
    /** The data, by field. `undefined` when nothing was run, such as for a wrong argument. */
    readonly data: Readonly<Record<string, unknown>> | null | undefined;
    /** What went wrong. Empty when everything worked. */
    readonly errors: readonly IGraphqlErrorDetails[];
}

/**
 * Options for a GraphQL call that resolves whatever the answer is.
 *
 * @public
 */
export interface IGraphqlRawOptions extends ICallControls {
    /** Whether to send it as nobody: without a token, cookies or a saved login. */
    readonly anonymous?: boolean;
}

/**
 * Options for a query that is written as text.
 *
 * @public
 */
export interface IGraphqlSendOptions extends IGraphqlRawOptions {
    /** The values of the variables in the text. */
    readonly variables?: Readonly<Record<string, unknown>>;
}

/**
 * What a call of a field takes: its arguments and the fields to ask for, each only when the field has
 * any, and options.
 *
 * @typeParam TField - The field.
 * @typeParam TArgs - Its arguments.
 * @typeParam TChosen - The selection.
 * @typeParam TOptions - The options.
 *
 * @public
 */
export type TGraphqlInputs<TField, TArgs, TChosen, TOptions> = [
    ...([TGraphqlArgs<TField>] extends [never] ? [] : [args: TArgs]),
    ...([TGraphqlNamed<TGraphqlFieldType<TField>>] extends [IGraphqlObject]
        ? [selection: TChosen]
        : []),
    options?: TOptions,
];

/**
 * One query or mutation of a GraphQL API.
 *
 * @typeParam TField - The field of the schema.
 *
 * @public
 */
export interface IGraphqlCall<TField> {
    /**
     * Sends it, and gives the fields that you asked for.
     *
     * @throws A `GraphqlError` when the answer has any error, also when it has data as well.
     */
    <const TChosen extends TGraphqlSelection<TGraphqlNamed<TGraphqlFieldType<TField>>>>(
        ...inputs: TGraphqlInputs<
            TField,
            TGraphqlArgs<TField>,
            TChosen &
                TGraphqlKnown<TChosen, TGraphqlSelection<TGraphqlNamed<TGraphqlFieldType<TField>>>>,
            ICallControls
        >
    ): Promise<TGraphqlResult<TGraphqlFieldType<TField>, TChosen>>;
    /**
     * Sends it without checking the arguments, and resolves whatever the answer is. For testing what
     * the API refuses.
     */
    readonly raw: (
        ...inputs: TGraphqlInputs<
            TField,
            Readonly<Partial<Record<keyof TGraphqlArgs<TField>, unknown>>>,
            TGraphqlSelection<TGraphqlNamed<TGraphqlFieldType<TField>>>,
            IGraphqlRawOptions
        >
    ) => Promise<IGraphqlAnswer>;
}

/**
 * The calls for the fields of a type.
 *
 * @typeParam TType - The type of the queries or the mutations.
 *
 * @public
 */
export type TGraphqlCalls<TType> = TType extends IGraphqlObject
    ? { readonly [TName in keyof TType['fields']]: IGraphqlCall<TType['fields'][TName]> }
    : Readonly<Record<string, never>>;

/**
 * The typed client of a GraphQL API.
 *
 * @example
 * ```ts
 * const orders = await api.shop.query.orders({ status: 'OPEN' }, { id: true, items: { name: true } });
 * await api.shop.mutation.cancelOrder({ id: orders[0].id }, { status: true });
 * ```
 *
 * @typeParam TSchema - The types of its schema.
 *
 * @public
 */
export interface IGraphqlClient<TSchema extends IGraphqlSchema = IGraphqlSchema> {
    /** The queries, by name. */
    readonly query: TGraphqlCalls<TSchema['query']>;
    /** The mutations, by name. */
    readonly mutation: TGraphqlCalls<TSchema['mutation']>;
    /**
     * Sends a query that is written as text, without types, and resolves whatever the answer is.
     *
     * @param text - The query.
     * @param options - The variables, and whether to send it as nobody.
     * @returns The answer.
     */
    readonly send: (text: string, options?: IGraphqlSendOptions) => Promise<IGraphqlAnswer>;
}
