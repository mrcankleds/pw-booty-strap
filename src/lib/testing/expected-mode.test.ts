import { describe, expect, test } from 'bun:test';
import { expectedMode } from './expected-mode.ts';

describe('expectedMode', () => {
    test('is the requested mode on POSIX systems', () => {
        expect(expectedMode(0o600, 'linux')).toBe(0o600);
        expect(expectedMode(0o700, 'darwin')).toBe(0o700);
    });

    test('says only whether the file is writable on Windows', () => {
        expect(expectedMode(0o600, 'win32')).toBe(0o666);
        expect(expectedMode(0o400, 'win32')).toBe(0o444);
    });
});
