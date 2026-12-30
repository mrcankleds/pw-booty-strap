// Turns a response into checked items.

import type { IStreamEvent, IStreamMeta } from '../../types/index.ts';
import type { IApiOperationRef } from '../ApiError.ts';
import { networkError, transportError } from '../fetch/index.ts';
import type { IOpenStream } from './ApiStream.ts';
import { eventsIn, textIn, valuesIn, type IRawItem } from './read-items.ts';

/** The media type of events. */
const EVENTS = 'text/event-stream';

/** What several APIs of language models send as their last event. It is not JSON. */
const END_MARK = '[DONE]';

/** What reading a stream needs. */
interface IStreamSource {
    /** The operation, for errors. */
    readonly operation: IApiOperationRef;
    /** The description of its stream. */
    readonly stream: IStreamMeta;
    /** The signal of the caller. */
    readonly signal: AbortSignal | undefined;
    /** Checks what an item holds. */
    readonly check: (data: unknown) => Promise<unknown>;
}

/**
 * Reads what an item holds.
 *
 * @param text - Its text.
 * @param isText - Whether the schema says that it is text.
 * @returns The JSON value, or the text when it is not JSON. The check then says what is wrong with it.
 */
function valueOf(text: string, isText: boolean): unknown {
    if (isText) {
        return text;
    }
    try {
        const parsed: unknown = JSON.parse(text);
        return parsed;
    } catch {
        return text;
    }
}

/**
 * Starts to read a successful response.
 *
 * @param response - The response, whose body has not been read.
 * @param source - The operation, and how to check its items.
 * @returns The open connection.
 * @throws An `Error` when the server answered with something else than events.
 *
 * @internal
 */
export async function openStream(response: Response, source: IStreamSource): Promise<IOpenStream> {
    const { operation, stream, signal, check } = source;
    const { operationId, method, path } = operation;
    const reader = response.body?.getReader();
    const close = async (): Promise<void> => {
        // It rejects when the connection broke, which reading has told already.
        await reader?.cancel().catch(() => undefined);
    };
    const [given = ''] = (response.headers.get('content-type') ?? '').split(';');
    const isEvents = stream.type.toLowerCase().startsWith(EVENTS);
    if (isEvents && reader !== undefined && given.trim().toLowerCase() !== EVENTS) {
        await close();
        throw new Error(
            `${operationId} answered with ${given === '' ? 'no media type' : given.trim()} instead of a stream: ${method} ${path}. Some APIs only stream when the body asks for it, such as with \`stream: true\`.`,
        );
    }

    /**
     * Splits the body into items.
     *
     * @returns The items, or none for an answer without a body.
     */
    const raw = (): AsyncGenerator<IRawItem, void, undefined> => {
        const text = reader === undefined ? noText() : textIn(reader);
        return isEvents ? eventsIn(text) : valuesIn(text, /json-seq/iu.test(stream.type));
    };
    /**
     * Reads and checks the items.
     *
     * @returns The items.
     */
    async function* events(): AsyncGenerator<IStreamEvent, void, undefined> {
        const items = raw();
        for (;;) {
            const { done, value } = await items.next().catch((error: unknown) => {
                signal?.throwIfAborted();
                throw transportError(networkError(error), `Reading ${method} ${path}`);
            });
            if (done === true || (isEvents && stream.isText !== true && value.data === END_MARK)) {
                return;
            }
            yield { ...value, data: await check(valueOf(value.data, stream.isText === true)) };
        }
    }
    return { events: events(), close };
}

/**
 * Gives the text of an answer without a body.
 *
 * @returns Nothing.
 */
async function* noText(): AsyncGenerator<string, void, undefined> {
    // An answer such as 204 has no items.
}
