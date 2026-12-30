// Splits the text of a stream into its items.

/**
 * One item as it arrived.
 *
 * @internal
 */
export interface IRawItem {
    /** Its text. */
    readonly data: string;
    /** The name of the event. */
    readonly event?: string;
    /** The last identifier that the server gave. */
    readonly id?: string;
}

/**
 * Decodes the bytes of a body as they arrive.
 *
 * @param reader - Reads the body.
 * @returns The text, in parts of any length.
 *
 * @internal
 */
export async function* textIn(
    reader: Pick<ReadableStreamDefaultReader<Uint8Array>, 'read'>,
): AsyncGenerator<string, void, undefined> {
    const decoder = new TextDecoder();
    for (;;) {
        const { done, value } = await reader.read();
        yield done ? decoder.decode() : decoder.decode(value, { stream: true });
        if (done) {
            return;
        }
    }
}

/**
 * Splits text into lines, which end in any of the three ways that an event stream allows.
 *
 * @param parts - The text.
 * @returns Each line without its end. The last one is given too when it has none.
 */
async function* linesIn(parts: AsyncIterable<string>): AsyncGenerator<string, void, undefined> {
    let rest = '';
    // The two characters of one line end can arrive apart. The line is not kept waiting for that.
    let endedInReturn = false;
    for await (const part of parts) {
        const text = endedInReturn && part.startsWith('\n') ? part.slice(1) : part;
        endedInReturn = part === '' ? endedInReturn : part.endsWith('\r');
        const lines = (rest + text).split(/\r\n|\n|\r/u);
        rest = lines.pop() ?? '';
        yield* lines;
    }
    if (rest !== '') {
        yield rest;
    }
}

/**
 * Splits a line of an event stream into its field and value.
 *
 * @param line - The line.
 * @returns Both. The field is empty for a comment, which servers send to keep a connection open.
 */
function fieldOf(line: string): readonly [field: string, value: string] {
    const colon = line.indexOf(':');
    return colon === -1
        ? [line, '']
        : [line.slice(0, colon), line.slice(colon + 1).replace(/^ /u, '')];
}

/**
 * Reads the events of `text/event-stream`, by the rules of the HTML standard: an event ends with an
 * empty line, and one that the stream breaks off is not given.
 *
 * @param parts - The text.
 * @returns The events that have data.
 *
 * @internal
 */
export async function* eventsIn(
    parts: AsyncIterable<string>,
): AsyncGenerator<IRawItem, void, undefined> {
    let data: string[] = [];
    let event = '';
    let id = '';
    for await (const line of linesIn(parts)) {
        if (line === '') {
            if (data.length > 0) {
                yield {
                    data: data.join('\n'),
                    ...(event === '' ? {} : { event }),
                    ...(id === '' ? {} : { id }),
                };
            }
            data = [];
            event = '';
            continue;
        }
        const [field, value] = fieldOf(line);
        if (field === 'data') {
            data.push(value);
        } else if (field === 'event') {
            event = value;
        } else if (field === 'id') {
            id = value;
        }
    }
}

/**
 * Reads the JSON values of JSON Lines, or of a JSON text sequence, where a control character starts
 * each value.
 *
 * @param parts - The text.
 * @param isSequence - Whether it is a sequence, whose values can have line breaks in them.
 * @returns The text of each value.
 *
 * @internal
 */
export async function* valuesIn(
    parts: AsyncIterable<string>,
    isSequence: boolean,
): AsyncGenerator<IRawItem, void, undefined> {
    const separator = isSequence ? '\u001E' : '\n';
    let rest = '';
    for await (const part of parts) {
        const values = (rest + part).split(separator);
        rest = values.pop() ?? '';
        yield* values.filter((value) => value.trim() !== '').map((data) => ({ data }));
    }
    if (rest.trim() !== '') {
        yield { data: rest };
    }
}
