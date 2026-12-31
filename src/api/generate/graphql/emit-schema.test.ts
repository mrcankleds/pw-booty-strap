import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { buildSchema } from 'graphql';
import { renderGraphqlWrapper, renderSchema } from './emit-schema.ts';

const LIBRARY = buildSchema(
    readFileSync(
        new URL('../../../../tests/api/fixtures/library.graphql', import.meta.url),
        'utf8',
    ),
    { assumeValidSDL: true },
);

// `generate.test.ts` compiles this file, and `graphql-client.test.ts` sends queries with it.
describe('renderSchema', () => {
    const lines = renderSchema('library', LIBRARY)
        .split('\n')
        .map((line) => line.trim());

    test.each([
        ['an enum as its values', "Kind: 'BOOK' | 'FILM';"],
        [
            'an input with optional fields, which can hold itself',
            "Filter: { kind: ILibraryEnums['Kind']; text?: string | null | undefined; and?: readonly (ILibraryInputs['Filter'])[] | null | undefined };",
        ],
        [
            'an input that takes exactly one of its fields',
            'Which: { name: string; email?: never } | { name?: never; email: string };',
        ],
        ['a known scalar', 'added: { type: string | null };'],
        ['an unknown scalar', 'price: { type: unknown | null };'],
        [
            'arguments, of which one with a default can be left out',
            'cover: { type: string; args: { size?: number | null | undefined } };',
        ],
        ['a list', "find: { type: (ILibraryTypes['Found'])[]; args: { text: string } };"],
        ['the members of a union', "name: 'Book' | 'Film' | 'Person';"],
        [
            'the members of an interface',
            "possible: { Book: ILibraryTypes['Book']; Film: ILibraryTypes['Film'] };",
        ],
        [
            'a description on one line',
            String.raw`/** Something to borrow. It has a comment end *\/ in its description. */`,
        ],
    ])('writes %s', (_name, line) => {
        expect(lines).toContain(line);
    });

    test('leaves out subscriptions, and whatever the client can do without', () => {
        const text = lines.join('\n');
        expect(text).not.toContain("subscription: '");
        expect(text.slice(text.indexOf('fields: {', text.indexOf('LIBRARY_SCHEMA')))).not.toContain(
            'Studio: {',
        );
    });

    test('needs queries', () => {
        const schema = buildSchema('type Book { id: ID }');
        expect(() => renderSchema('library', schema)).toThrow('has no queries');
    });

    test('writes no empty interface, which linters refuse', () => {
        const text = renderSchema('library', buildSchema('type Query { a: Int }'));
        expect(text).not.toMatch(/interface \w+ \{\s*\}/u);
        expect(text).toContain('export interface ILibraryTypes {');
    });

    test('can do without mutations', () => {
        expect(renderSchema('library', buildSchema('type Query { a: Int }'))).not.toContain(
            'mutation',
        );
    });
});

test('renderGraphqlWrapper shows error bodies only when the config says so', () => {
    const input = { slug: 'library', baseUrl: 'https://library.test/graphql' };
    expect(renderGraphqlWrapper({ ...input, includeErrorBody: true })).toContain(
        'includeErrorBody: true,',
    );
    const text = renderGraphqlWrapper({ ...input, includeErrorBody: false });
    expect(text).not.toContain('includeErrorBody');
    expect(text).toContain("baseUrl: 'https://library.test/graphql',");
});
