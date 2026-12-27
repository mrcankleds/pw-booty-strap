import { describe, expect, test } from 'bun:test';
import { commandText, shellQuote } from './shell-quote.ts';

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

describe('commandText', () => {
    test('puts ranges in double quotes on every system', () => {
        for (const platform of ['win32', 'linux'] as const) {
            expect(commandText(['npm', 'install', '@a/b@1.2.3', 'zod@^4.0.0'], platform)).toBe(
                'npm install @a/b@1.2.3 "zod@^4.0.0"',
            );
        }
    });

    test('leaves what they do not protect to shellQuote', () => {
        expect(commandText(['npm', 'pack', '/tmp/$HOME x'], 'linux')).toBe(
            "npm pack '/tmp/$HOME x'",
        );
        expect(commandText(['npm', 'pack', String.raw`C:\a b`], 'win32')).toBe(
            String.raw`npm pack "C:\a b"`,
        );
    });
});
