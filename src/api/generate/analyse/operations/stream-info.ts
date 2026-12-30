// What a normalised document says about an operation that answers with a stream.

import { childRecord, type TJsonObject } from '../../spec/json.ts';

/**
 * An answer that is a stream: events, which may not end, or one JSON value after another.
 *
 * @internal
 */
export interface IStreamInfo {
    /** Its media type, such as `text/event-stream`. */
    readonly type: string;
    /** Whether each item is text, rather than JSON. */
    readonly isText: boolean;
    /** Whether the operation has no other way to answer. */
    readonly isOnly: boolean;
    /** The name of the schema of one item, when the document describes it. */
    readonly schemaName: string | undefined;
}

/** The key that holds the description. A document from outside cannot set it. */
const STREAM_KEY = 'x-pw-booty-strap-stream';

/**
 * Writes the description of an operation's stream, or removes one that was there.
 *
 * @param operation - The operation, changed in place.
 * @param stream - The description, if it answers with a stream.
 *
 * @internal
 */
export function setStream(operation: TJsonObject, stream: IStreamInfo | undefined): void {
    if (stream === undefined) {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- a constant key
        delete operation[STREAM_KEY];
    } else {
        operation[STREAM_KEY] = stream;
    }
}

/**
 * Reads the description of an operation's stream.
 *
 * @param operation - An operation of a normalised document.
 * @returns The description, or `undefined` when it does not answer with a stream.
 *
 * @internal
 */
export function streamOf(operation: TJsonObject): IStreamInfo | undefined {
    const { type, isText, isOnly, schemaName } = childRecord(operation, STREAM_KEY) ?? {};
    return typeof type === 'string'
        ? {
              type,
              isText: isText === true,
              isOnly: isOnly === true,
              schemaName: typeof schemaName === 'string' ? schemaName : undefined,
          }
        : undefined;
}
