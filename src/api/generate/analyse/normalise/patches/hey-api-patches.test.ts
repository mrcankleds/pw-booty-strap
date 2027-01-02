import { describe, expect, test } from 'bun:test';
import type { TJsonObject } from '../../../spec/json.ts';
import {
    escapeCommentText,
    patchQueryStyles,
    patchSchemas,
    WHOLE_NUMBER_FORMAT,
} from './hey-api-patches.ts';
import { SpecDocument } from '../../SpecDocument.ts';

/** Patches a copy of a schema and returns it. */
function patched(schema: unknown): unknown {
    const copy = structuredClone(schema);
    patchSchemas(copy, []);
    return copy;
}

/** Runs the style patch on one query parameter. */
function patchParameter(
    parameter: TJsonObject,
    schemas: TJsonObject = {},
): { parameter: TJsonObject; warnings: string[] } {
    const copy = { in: 'query', name: 'ids', ...parameter };
    const warnings: string[] = [];
    patchQueryStyles(
        new SpecDocument(
            {
                paths: { '/pets': { get: { parameters: [copy], responses: {} } } },
                components: { schemas },
            },
            '3.1',
        ),
        warnings,
    );
    return { parameter: copy, warnings };
}

describe('escapeCommentText', () => {
    test('leaves nothing that closes a comment, however the marks overlap', () => {
        for (const text of ['*/', '*//', '**//', '*/*/', '/*/', '*/\n*/', '***///']) {
            const escaped = escapeCommentText(text);
            expect(escaped).not.toContain('*/');
            // hey-api then removes comment marks itself, which must not form a new one.
            expect(escaped.replaceAll('*/', '*').replaceAll('/*', '*')).not.toContain('*/');
        }
    });

    test('keeps other text', () => {
        expect(escapeCommentText('src/* and a * b / c')).toBe('src/* and a * b / c');
    });
});

describe('patchSchemas', () => {
    test('escapes every key that reaches a comment, and no other string', () => {
        expect(
            patched({
                title: 'a*/',
                summary: 'b*/',
                description: 'c*/',
                deprecated: 'd*/',
                'x-enum-descriptions': ['e*/'],
                pattern: '^f*/$',
                enum: ['g*/'],
            }),
        ).toEqual({
            title: String.raw`a*\/`,
            summary: String.raw`b*\/`,
            description: String.raw`c*\/`,
            deprecated: String.raw`d*\/`,
            'x-enum-descriptions': [String.raw`e*\/`],
            pattern: String.raw`^f*\/$`,
            enum: ['g*/'],
        });
    });

    test('writes a pattern so that nothing in it can end a regular expression', () => {
        for (const [pattern, written] of [
            ['a/b', String.raw`a\/b`],
            [String.raw`a\/b`, String.raw`a\/b`],
            [String.raw`a\\/;evil();/`, String.raw`a\\\/;evil();\/`],
            ['a\nb', String.raw`a\nb`],
            ['a\\\nb', String.raw`a\nb`],
            // Some documents write the delimiters too.
            ['/^a$/', '^a$'],
            [String.raw`^\p{L}+$`, String.raw`^\p{L}+$`],
        ] as const) {
            expect(patched({ type: 'string', pattern })).toEqual({
                type: 'string',
                pattern: written,
            });
        }
    });

    test('leaves out a pattern that JavaScript cannot read, with a warning', () => {
        const schema: TJsonObject = { type: 'string', pattern: '(?i)abc' };
        const warnings: string[] = [];
        patchSchemas({ schema }, warnings);
        expect(schema).toEqual({ type: 'string' });
        expect(warnings.join('\n')).toContain('"(?i)abc"');
        expect(warnings).toHaveLength(1);
    });

    test('keeps a property that is called pattern', () => {
        const schema = { properties: { pattern: { type: 'string' } } };
        expect(patched(schema)).toEqual(schema);
    });

    test('replaces 64-bit formats at any depth, and keeps the bounds and other formats', () => {
        expect(
            patched({
                type: 'array',
                items: {
                    properties: {
                        id: { type: 'integer', format: 'int64', minimum: 1 },
                        // A property may itself be called `format`.
                        format: { type: ['integer', 'null'], format: 'int64' },
                        small: { type: 'integer', format: 'int32' },
                    },
                },
            }),
        ).toEqual({
            type: 'array',
            items: {
                properties: {
                    id: { type: 'integer', format: WHOLE_NUMBER_FORMAT, minimum: 1 },
                    format: { type: ['integer', 'null'], format: WHOLE_NUMBER_FORMAT },
                    small: { type: 'integer', format: 'int32' },
                },
            },
        });
    });

    test('keeps the lower bound of an unsigned integer, unless the schema has its own', () => {
        const type = 'integer';
        const format = WHOLE_NUMBER_FORMAT;
        expect(patched({ type, format: 'uint64' })).toEqual({ type, format, minimum: 0 });
        expect(patched({ type, format: 'uint64', minimum: 5 })).toEqual({
            type,
            format,
            minimum: 5,
        });
        expect(patched({ type, format: 'uint64', exclusiveMinimum: 5 })).toEqual({
            type,
            format,
            exclusiveMinimum: 5,
        });
    });

    test('drops a 64-bit format from anything that is not a number', () => {
        expect(patched({ type: 'string', format: 'int64' })).toEqual({ type: 'string' });
    });

    test('visits a shared node once, so a loop of aliases ends', () => {
        const node: TJsonObject = { description: 'a*/' };
        node['self'] = node;
        patchSchemas(node, []);
        expect(node['description']).toBe(String.raw`a*\/`);
    });
});

describe('patchQueryStyles', () => {
    test('sends a deepObject array as a repeated parameter, through a $ref too', () => {
        for (const schema of [{ type: 'array' }, { $ref: '#/components/schemas/Ids' }]) {
            const { parameter, warnings } = patchParameter(
                { style: 'deepObject', explode: false, schema },
                { Ids: { type: 'array', items: { type: 'string' } } },
            );
            expect(parameter).toMatchObject({ style: 'form', explode: true });
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain('GET /pets: query parameter "ids" is an array');
        }
    });

    test('replaces a delimited style on an object, which hey-api has no type for', () => {
        const { parameter } = patchParameter({
            style: 'pipeDelimited',
            schema: { type: 'object' },
        });
        expect(parameter).toMatchObject({ style: 'form', explode: false });
    });

    test('leaves the styles that can be sent alone', () => {
        for (const [style, type] of [
            ['deepObject', 'object'],
            ['form', 'array'],
            ['pipeDelimited', 'array'],
            ['form', 'string'],
        ] as const) {
            const { parameter, warnings } = patchParameter({ style, schema: { type } });
            expect(parameter).toEqual({ in: 'query', name: 'ids', style, schema: { type } });
            expect(warnings).toEqual([]);
        }
    });
});
