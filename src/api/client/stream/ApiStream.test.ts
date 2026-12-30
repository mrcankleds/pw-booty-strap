import { describe, expect, mock, test } from 'bun:test';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';
import type { IStreamEvent } from '../../types/index.ts';
import { ApiStream } from './ApiStream.ts';

/** Gives numbers without an end, or up to a last one. */
async function* numbers(last = Infinity): AsyncGenerator<IStreamEvent, void, undefined> {
    for (let data = 1; data <= last; data += 1) {
        yield await Promise.resolve({ data });
    }
}

/** Creates a stream of numbers, and counts how often it is opened and closed. */
function streamOf(last?: number) {
    const close = mock(async () => Promise.resolve());
    const open = mock(async () => Promise.resolve({ events: numbers(last), close }));
    return { stream: new ApiStream(open), open, close };
}

describe('ApiStream', () => {
    test('opens when somebody reads, and closes when they stop', async () => {
        const { stream, open, close } = streamOf();
        expect(open).not.toHaveBeenCalled();
        for await (const { data } of stream) {
            expect(close).not.toHaveBeenCalled();
            if (data === 3) {
                break;
            }
        }
        expect(open).toHaveBeenCalledTimes(1);
        expect(close).toHaveBeenCalledTimes(1);
    });

    test('closes when the loop throws', async () => {
        const { stream, close } = streamOf();
        const read = async (): Promise<void> => {
            for await (const { data } of stream) {
                if (data === 2) {
                    throw new Error('Stopped at 2');
                }
            }
        };
        expect(await rejectionOf(read())).toBe('Stopped at 2');
        expect(close).toHaveBeenCalledTimes(1);
    });

    test.each([
        [2, undefined, [{ data: 1 }, { data: 2 }]],
        [5, 1, [{ data: 1 }]],
        [0, undefined, []],
    ])('takes %p items of a stream that ends after %p', async (count, last, expected) => {
        const { stream, open, close } = streamOf(last);
        expect(await stream.take(count)).toEqual(expected);
        expect(open).toHaveBeenCalledTimes(1);
        expect(close).toHaveBeenCalledTimes(1);
    });

    test('finds an item, or says that there is none', async () => {
        const { stream, close } = streamOf();
        expect(await stream.find(({ data }) => data === 4)).toEqual({ data: 4 });
        expect(close).toHaveBeenCalledTimes(1);
        const ended = streamOf(2);
        expect(await rejectionOf(ended.stream.find(() => false))).toContain('none of its 2 items');
        expect(ended.close).toHaveBeenCalledTimes(1);
    });
});
