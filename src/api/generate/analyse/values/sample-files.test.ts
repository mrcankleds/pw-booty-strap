import { describe, expect, test } from 'bun:test';
import { fileCode, isFile } from './sample-files.ts';

const FILES = new Map<string, string>();

describe('isFile', () => {
    test.each([
        [{ format: 'binary' }, true],
        [{ contentMediaType: 'image/png' }, true],
        [{ contentMediaType: 'image/png', contentEncoding: 'base64' }, false],
        [{ contentMediaType: 'text/html' }, false],
        [{ type: 'string' }, false],
    ])('says for %j: %p', (keywords, expected) => {
        expect(isFile(keywords, FILES)).toBe(expected);
        expect(isFile(keywords, undefined)).toBe(false);
    });
});

describe('fileCode', () => {
    test.each([
        ['the first type that the form allows', {}, 'image/jpeg, image/png', 'x', "'image/jpeg'"],
        [
            'the type of the schema',
            { contentMediaType: 'image/gif' },
            undefined,
            'x',
            "'image/gif'",
        ],
        ['an image for any image', {}, 'image/*', 'x', "'image/png'"],
        [
            'the name when the type says nothing',
            {},
            'application/octet-stream',
            'userAvatar',
            "'image/png'",
        ],
        ['a PDF by its name', {}, undefined, 'signed_pdf', "'application/pdf'"],
        ['a CSV by its name', {}, undefined, 'csv', "'text/csv'"],
        ['text when nothing tells', {}, undefined, 'upload', ''],
    ])('uses %s', (_what, keywords, given, name, argument) => {
        expect(fileCode(keywords, given, name)).toBe(`sampleFile(${argument})`);
    });
});
