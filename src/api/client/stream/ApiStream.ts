// The stream that a call gives: it opens the connection when somebody reads, and always closes it.

import type { IApiStream, IStreamEvent } from '../../types/index.ts';

/**
 * An open connection.
 *
 * @internal
 */
export interface IOpenStream {
    /** The items, each checked. */
    readonly events: AsyncIterable<IStreamEvent>;
    /** Closes the connection, also when nothing was read. */
    readonly close: () => Promise<void>;
}

/**
 * The answer of an operation that streams.
 *
 * @internal
 */
export class ApiStream implements IApiStream {
    /** Sends the request. */
    readonly #open: () => Promise<IOpenStream>;

    /**
     * Creates a stream. Nothing is sent yet.
     *
     * @param open - Sends the request.
     */
    public constructor(open: () => Promise<IOpenStream>) {
        this.#open = open;
    }

    /**
     * Sends the request and reads the items.
     *
     * @returns The items. Leaving the loop closes the connection.
     */
    public async *[Symbol.asyncIterator](): AsyncGenerator<IStreamEvent, void, undefined> {
        const { events, close } = await this.#open();
        try {
            yield* events;
        } finally {
            await close();
        }
    }

    /**
     * Reads the first items, and closes the connection.
     *
     * @param count - How many. With `0`, it only checks that the stream opens.
     * @returns The items. There are fewer when the stream ends before.
     */
    public async take(count: number): Promise<IStreamEvent[]> {
        const taken: IStreamEvent[] = [];
        if (count < 1) {
            const { close } = await this.#open();
            await close();
            return taken;
        }
        for await (const event of this) {
            taken.push(event);
            if (taken.length >= count) {
                break;
            }
        }
        return taken;
    }

    /**
     * Reads until an item matches, and closes the connection.
     *
     * @param matches - Whether an item is the one.
     * @returns The item.
     * @throws An `Error` when the stream ends without one.
     */
    public async find(matches: (event: IStreamEvent) => boolean): Promise<IStreamEvent> {
        let count = 0;
        for await (const event of this) {
            if (matches(event)) {
                return event;
            }
            count += 1;
        }
        throw new Error(
            `The stream ended, and none of its ${String(count)} items is the one that \`find\` looks for.`,
        );
    }
}
