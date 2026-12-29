import { describe, expect, test } from 'bun:test';
import { escapeRegExp, spacedText } from './text-pattern.ts';

describe('escapeRegExp', () => {
    test('makes every special character literal', () => {
        const text = String.raw`a.b*c+d?e^f$g{h}i(j)k|l[m]n\o`;
        expect(new RegExp(`^${escapeRegExp(text)}$`, 'u').test(text)).toBe(true);
        expect(new RegExp(`^${escapeRegExp('a.b')}$`, 'u').test('axb')).toBe(false);
    });
});

describe('spacedText', () => {
    test('ignores how much whitespace is between words, and any around the text', () => {
        const pattern = new RegExp(`^${spacedText('  Report.pdf  (1 MB) ')}$`, 'u');
        expect(pattern.test('Report.pdf\n   (1 MB)')).toBe(true);
        expect(pattern.test('Report-pdf (1 MB)')).toBe(false);
        expect(pattern.test('Report.pdf(1 MB)')).toBe(false);
    });

    test('empty text matches anything', () => {
        expect(new RegExp(spacedText(' '), 'u').test('text')).toBe(true);
    });
});
