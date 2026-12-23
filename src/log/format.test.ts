import { describe, expect, test } from 'bun:test';
import { printable, safeUrl, withNewline } from './format.ts';

describe('safeUrl', () => {
    test('removes credentials, query and fragment', () => {
        const result = safeUrl('https://user:pw@example.com/spec.json?token=abc#frag');
        expect(result).toBe('https://example.com/spec.json?[redacted]');
    });

    test('keeps a URL without a query', () => {
        expect(safeUrl('http://example.com/a/b.json')).toBe('http://example.com/a/b.json');
    });

    test('passes file paths through', () => {
        expect(safeUrl('docs/api-schema/users.json')).toBe('docs/api-schema/users.json');
        expect(safeUrl('C:\\specs\\a.json')).toBe('C:\\specs\\a.json');
    });
});

describe('withNewline', () => {
    test('adds a line break when missing', () => {
        expect(withNewline('hello')).toBe('hello\n');
    });

    test('keeps a single existing line break', () => {
        expect(withNewline('hello\n')).toBe('hello\n');
    });
});

describe('printable', () => {
    test('shows control characters instead of sending them to the terminal', () => {
        expect(printable('a\u001B[2Jb\u0007c\u009Bd\re\u007F')).toBe(
            String.raw`a\u001b[2Jb\u0007c\u009bd\u000de\u007f`,
        );
    });

    test('keeps line breaks, tabs and other text', () => {
        expect(printable('a\n\tb\r\nc é 漢 🎭')).toBe('a\n\tb\r\nc é 漢 🎭');
    });
});
