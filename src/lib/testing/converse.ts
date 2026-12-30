// Plays the part of a user who answers questions in a terminal, for tests.

import { PassThrough } from 'node:stream';
import type { ITerminal } from '../process/index.ts';

/** What came out of a conversation. */
interface IConversation<T> {
    /** What the code under test returned. */
    readonly result: T;
    /** Everything it wrote to the terminal. */
    readonly shown: string;
}

/**
 * Answers each question in turn, and then ends the input.
 *
 * @typeParam T - What the code under test returns.
 * @param answers - What to type. Every text that ends with a colon and a space is a question, and so
 * is one that ends with a question mark and a space.
 * @param talk - The code under test, with the terminal to use.
 * @returns Its result, and what it showed.
 */
export async function converse<T>(
    answers: readonly string[],
    talk: (terminal: ITerminal) => Promise<T>,
): Promise<IConversation<T>> {
    const input = Object.assign(new PassThrough(), { isTTY: true });
    const output = Object.assign(new PassThrough(), { isTTY: true });
    const left = [...answers];
    let shown = '';
    output.on('data', (chunk: Buffer) => {
        shown += chunk.toString();
        if (/[:?] $/u.test(chunk.toString())) {
            const next = left.shift();
            if (next === undefined) {
                input.end();
            } else {
                input.write(`${next}\n`);
            }
        }
    });
    return { result: await talk({ input, output }), shown };
}
