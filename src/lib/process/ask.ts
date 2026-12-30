// Asks the user a question in the terminal.

import { createInterface } from 'node:readline/promises';

/**
 * Where the user is. `isTTY` is only set when somebody can answer.
 *
 * @internal
 */
export interface ITerminal {
    /** Where answers come from. */
    readonly input: NodeJS.ReadableStream & { readonly isTTY?: boolean };
    /** Where questions go. */
    readonly output: NodeJS.WritableStream & { readonly isTTY?: boolean };
}

/**
 * The terminal that this process was started in.
 *
 * @internal
 */
export const OWN_TERMINAL: ITerminal = { input: process.stdin, output: process.stdout };

/**
 * A question, and how to understand the answer.
 *
 * @typeParam T - What an answer means.
 *
 * @internal
 */
export interface IQuestion<T> {
    /** The text before the cursor. */
    readonly text: string;
    /** Reads an answer. It gives `undefined` for one that makes no sense. */
    readonly read: (answer: string) => T | undefined;
    /** What to say about an answer that makes no sense, before asking again. */
    readonly hint: string;
}

/**
 * Tells whether somebody can answer a question. In CI, for example, nobody can.
 *
 * @param terminal - Where the user is.
 * @returns `true` if both sides are a real terminal.
 *
 * @internal
 */
export const canAnswer = (terminal: ITerminal): boolean =>
    terminal.input.isTTY === true && terminal.output.isTTY === true;

/**
 * Asks until the answer makes sense.
 *
 * @typeParam T - What an answer means.
 * @param question - The question.
 * @param terminal - Where the user is.
 * @returns What the answer means, or `undefined` when the input ends, as with Ctrl+C.
 *
 * @internal
 */
export async function ask<T>(question: IQuestion<T>, terminal: ITerminal): Promise<T | undefined> {
    const { input, output } = terminal;
    const lines = createInterface({ input, output });
    // Without this, the question would stay open for ever when the input ends.
    const ended = new AbortController();
    lines.once('close', () => {
        ended.abort();
    });
    try {
        for (;;) {
            const answer = await lines
                .question(question.text, { signal: ended.signal })
                .catch(() => undefined);
            if (answer === undefined) {
                return undefined;
            }
            const meaning = question.read(answer);
            if (meaning !== undefined) {
                return meaning;
            }
            output.write(`${question.hint}\n`);
        }
    } finally {
        lines.close();
    }
}
