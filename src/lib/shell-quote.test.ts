import { describe, expect, test } from 'bun:test';
import { shellQuote } from './shell-quote.ts';

describe('shellQuote', () => {
    for (const platform of ['win32', 'darwin', 'linux'] as const) {
        test(`leaves a plain word alone on ${platform}`, () => {
            expect(shellQuote('../my-tests', platform)).toBe('../my-tests');
        });
    }

    test('uses double quotes on Windows', () => {
        expect(shellQuote(String.raw`C:\Users\Ann Lee\it's`, 'win32')).toBe(
            String.raw`"C:\Users\Ann Lee\it's"`,
        );
    });

    test('uses single quotes elsewhere, so that $ stays literal', () => {
        expect(shellQuote("it's $HOME", 'linux')).toBe(String.raw`'it'\''s $HOME'`);
    });
});
