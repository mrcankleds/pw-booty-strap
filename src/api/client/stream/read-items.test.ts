import { describe, expect, test } from 'bun:test';
import { eventsIn, textIn, valuesIn, type IRawItem } from './read-items.ts';

/** Gives some text in parts. */
async function* inParts(...parts: readonly string[]): AsyncGenerator<string> {
    for (const part of parts) {
        yield await Promise.resolve(part);
    }
}

/** Reads every item. */
async function all(items: AsyncIterable<IRawItem>): Promise<readonly IRawItem[]> {
    return Array.fromAsync(items);
}

describe('textIn', () => {
    test('puts a character together whose bytes arrive apart', async () => {
        const bytes = new TextEncoder().encode('a€b');
        const body = new Response(
            new ReadableStream<Uint8Array>({
                start: (controller) => {
                    controller.enqueue(bytes.slice(0, 2));
                    controller.enqueue(bytes.slice(2));
                    controller.close();
                },
            }),
        ).body;
        if (body === null) {
            throw new Error('No body.');
        }
        expect((await Array.fromAsync(textIn(body.getReader()))).join('')).toBe('a€b');
    });
});

describe('eventsIn', () => {
    test('reads names, identifiers and data of several lines, and skips comments', async () => {
        const text =
            ': hello\n\nid: 7\nevent: price\ndata: {"a":\ndata:1}\nretry: 5\n\ndata\n\ndata: x\n\n';
        expect(await all(eventsIn(inParts(text)))).toEqual([
            { data: '{"a":\n1}', event: 'price', id: '7' },
            { data: '', id: '7' },
            { data: 'x', id: '7' },
        ]);
    });

    test.each([
        ['one character at a time', Array.from('data: a\r\ndata: b\r\n\r\ndata: c\r\n\r\n')],
        ['with a line end that arrives apart', ['data: a\r', '\ndata: b\r\n\r', '\ndata: c\r\r']],
        ['with an empty part in it', ['data: a\r', '', '\ndata: b\n\n', 'data: c\n\n']],
    ])('reads text %s', async (_how, parts) => {
        expect(await all(eventsIn(inParts(...parts)))).toEqual([{ data: 'a\nb' }, { data: 'c' }]);
    });

    test('leaves out an event that breaks off, and one without data', async () => {
        expect(await all(eventsIn(inParts('event: ping\n\ndata: a\n\ndata: b')))).toEqual([
            { data: 'a' },
        ]);
    });
});

describe('valuesIn', () => {
    test('reads one value for each line, also the last one without a line end', async () => {
        const items = valuesIn(inParts('{"a":1}\n{"a"', ':2}\r\n\n{"a":3}'), false);
        expect((await all(items)).map(({ data }) => JSON.parse(data) as unknown)).toEqual([
            { a: 1 },
            { a: 2 },
            { a: 3 },
        ]);
    });

    test('reads values of a sequence, which can have line breaks', async () => {
        const items = valuesIn(inParts('\u001E{"a":\n1}\n\u001E', '2\n'), true);
        expect((await all(items)).map(({ data }) => JSON.parse(data) as unknown)).toEqual([
            { a: 1 },
            2,
        ]);
    });
});
