// The arguments of the endpoint methods, in the order identifier, body, options.

import type { ICallControls, IOperationRequest } from '../operation-types.ts';
import type { IRawOptions } from './call-types.ts';

/**
 * Whether `T` is a union of more than one member.
 *
 * @typeParam T - The type to test.
 * @typeParam TWhole - The whole of `T`; leave it as the default.
 *
 * @public
 */
export type TIsUnion<T, TWhole = T> = T extends unknown
    ? [TWhole] extends [T]
        ? false
        : true
    : never;

/**
 * The identifier arguments of an operation: none, the one value its path needs, or an object of
 * named values when the path needs several.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TIdentifierArgs<TRequest extends IOperationRequest> = TRequest extends {
    /** The path parameters. */
    readonly path: infer TPath extends object;
}
    ? TIsUnion<keyof TPath> extends true
        ? [identifiers: TPath]
        : [identifier: TPath[keyof TPath]]
    : [];

/**
 * The options that an endpoint method takes last: the query and header parameters that the schema
 * declares, and an abort signal.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TEndpointOptions<TRequest extends IOperationRequest> = Pick<
    TRequest,
    {
        [TKey in keyof TRequest & ('query' | 'headers')]-?: [
            Exclude<TRequest[TKey], undefined>,
        ] extends [never]
            ? never
            : TKey;
    }[keyof TRequest & ('query' | 'headers')]
> &
    ICallControls;

/**
 * The options argument, which may be left out only when nothing in it is required.
 *
 * @typeParam TOptions - The options type.
 *
 * @public
 */
export type TOptionsArgs<TOptions extends object> =
    // `Partial<T>` is assignable to `T` only when every property of `T` is already optional.
    Partial<TOptions> extends TOptions ? [options?: TOptions] : [options: TOptions];

/**
 * The body argument followed by the options argument.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TBodyAndOptionsArgs<TRequest extends IOperationRequest> = [
    Exclude<TRequest['body'], undefined>,
] extends [never]
    ? TOptionsArgs<TEndpointOptions<TRequest>>
    : TRequest extends {
            /** A body that the schema requires. */
            readonly body: infer TBody;
        }
      ? [body: TBody, ...TOptionsArgs<TEndpointOptions<TRequest>>]
      : TOptionsArgs<TEndpointOptions<TRequest>> extends [unknown]
        ? [body: TRequest['body'], options: TEndpointOptions<TRequest>]
        : [body?: TRequest['body'], options?: TEndpointOptions<TRequest>];

/**
 * The arguments of an endpoint method, always in the order identifier, body, options. Those that
 * the operation does not have are left out.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TEndpointArgs<TRequest extends IOperationRequest> = [
    ...TIdentifierArgs<TRequest>,
    ...TBodyAndOptionsArgs<TRequest>,
];

/**
 * An identifier that `raw` puts in the path, whatever type the schema asks for.
 *
 * @public
 */
export type TRawIdentifier = string | number | bigint | boolean;

/**
 * The identifier arguments of `raw`: those of {@link TIdentifierArgs}, with any values.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TRawIdentifierArgs<TRequest extends IOperationRequest> =
    TIdentifierArgs<TRequest> extends []
        ? []
        : TIsUnion<keyof TRequest['path']> extends true
          ? [identifiers: Readonly<Record<keyof TRequest['path'], TRawIdentifier>>]
          : [identifier: TRawIdentifier];

/**
 * The body and options arguments of `raw`. The body, if the operation has one, can be anything.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TRawBodyAndOptionsArgs<TRequest extends IOperationRequest> = [
    Exclude<TRequest['body'], undefined>,
] extends [never]
    ? [options?: IRawOptions]
    : [body?: unknown, options?: IRawOptions];

/**
 * The arguments of `raw`: those of the plain call, in the same order, with any values.
 *
 * @typeParam TRequest - The operation's hey-api request type.
 *
 * @public
 */
export type TRawArgs<TRequest extends IOperationRequest> = [
    ...TRawIdentifierArgs<TRequest>,
    ...TRawBodyAndOptionsArgs<TRequest>,
];
