// The types of answers that are streams: events, or one JSON value after another.

import type { IResponseSchema } from './operation-types.ts';

/**
 * One item of a stream.
 *
 * @typeParam TData - What the schema says that an item holds.
 *
 * @public
 */
export interface IStreamEvent<TData = unknown> {
    /** What the item holds, already validated against the schema. */
    readonly data: TData;
    /** The name of the event. Only `text/event-stream` has names, and only for some events. */
    readonly event?: string;
    /** The last identifier that the server gave an event. Only `text/event-stream` has them. */
    readonly id?: string;
}

/**
 * The answer of an operation that streams. Go through it with `for await`, or use one of its methods.
 * All of them close the connection when they stop.
 *
 * @remarks
 * The request is sent when you start to read, and once for each time that you do.
 *
 * @example
 * ```ts
 * for await (const { data } of api.shop.endpoint('/stock/updates').get.stream()) {
 *     console.log(data.stock);
 *     break; // closes the connection
 * }
 * ```
 *
 * @typeParam TData - What one item holds.
 *
 * @public
 */
export interface IApiStream<TData = unknown> extends AsyncIterable<IStreamEvent<TData>> {
    /**
     * Reads the first items, and closes the connection.
     *
     * @param count - How many. With `0`, it only checks that the stream opens.
     * @returns The items. There are fewer when the stream ends before.
     */
    readonly take: (count: number) => Promise<IStreamEvent<TData>[]>;
    /**
     * Reads until an item matches, and closes the connection.
     *
     * @example
     * ```ts
     * const soldOut = await updates.find(({ data }) => data.stock === 0);
     * ```
     *
     * @param matches - Whether an item is the one.
     * @returns The item.
     * @throws An `Error` when the stream ends without one.
     */
    readonly find: (
        matches: (event: IStreamEvent<TData>) => boolean,
    ) => Promise<IStreamEvent<TData>>;
}

/**
 * The compile-time description of an operation's stream, emitted into the generated wrapper.
 *
 * @public
 */
export interface IStreamTypes {
    /** What one item holds. */
    readonly item: unknown;
    /** Whether the operation has no other way to answer. */
    readonly isOnly: boolean;
}

/**
 * The runtime description of an operation's stream, emitted into the generated wrapper.
 *
 * @public
 */
export interface IStreamMeta {
    /** Its media type, such as `"text/event-stream"`. */
    readonly type: string;
    /** `true` when each item is text, rather than JSON. */
    readonly isText?: boolean;
    /** `true` when the operation has no other way to answer. */
    readonly isOnly?: boolean;
    /** Validates one item. */
    readonly item: IResponseSchema;
}

/**
 * The `stream` member of a call, or `unknown` when the operation does not stream.
 *
 * @typeParam TOperation - The operation's types.
 * @typeParam TArgs - The arguments of the call.
 *
 * @public
 */
export type TStreamMember<TOperation, TArgs extends readonly unknown[]> = TOperation extends {
    /** The operation's stream. */
    readonly stream: {
        /** What one item holds. */
        readonly item: infer TItem;
    };
}
    ? {
          /**
           * Reads the answer while it arrives, one item at a time.
           *
           * @remarks
           * Reading throws an `ApiError` for an error status, and an `ApiValidationError` for an item
           * that does not match the schema.
           *
           * @returns The stream. The request is sent when you start to read it.
           */
          readonly stream: (...args: TArgs) => IApiStream<TItem>;
      }
    : unknown;

/**
 * Whether an operation can only answer with a stream, so that a call that waits for the whole answer
 * may never end.
 *
 * @typeParam TOperation - The operation's types.
 *
 * @public
 */
export type TOnlyStreams<TOperation> = TOperation extends {
    /** The operation's stream. */
    readonly stream: {
        /** The operation has no other way to answer. */
        readonly isOnly: true;
    };
}
    ? true
    : false;
