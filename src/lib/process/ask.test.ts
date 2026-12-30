import { expect, test } from 'bun:test';
import { PassThrough } from 'node:stream';
import { ask, canAnswer } from './ask.ts';
import { converse } from '../testing/converse.ts';

/** A question that only takes a number. */
const HOW_MANY = {
    text: 'How many? ',
    read: (answer: string) => (/^\d+$/u.test(answer) ? Number(answer) : undefined),
    hint: 'Give a number.',
};

test('asks again until the answer makes sense', async () => {
    const { result, shown } = await converse(['some', '3'], async (terminal) =>
        ask(HOW_MANY, terminal),
    );
    expect(result).toBe(3);
    expect(shown.split('How many?')).toHaveLength(3);
    expect(shown).toContain('Give a number.');
});

test('gives nothing when the input ends', async () => {
    const { result } = await converse([], async (terminal) => ask(HOW_MANY, terminal));
    expect(result).toBeUndefined();
});

test('only a real terminal on both sides can answer', () => {
    const real = Object.assign(new PassThrough(), { isTTY: true });
    expect(canAnswer({ input: real, output: real })).toBe(true);
    expect(canAnswer({ input: real, output: new PassThrough() })).toBe(false);
    expect(canAnswer({ input: new PassThrough(), output: real })).toBe(false);
});
