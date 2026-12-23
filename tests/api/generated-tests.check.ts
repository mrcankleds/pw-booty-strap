// Compile-time tests for `test-data.ts`: `bun run typecheck` fails if any `@ts-expect-error` below
// stops being an error. Nothing runs.

import type { TApiTestData } from 'pw-booty-strap/api';
import type { test } from './.generated/crud/api/index.ts';
import type { TEST_DATA } from './fixtures/library-test-data.ts';

type TLibraryData = TApiTestData<'library', typeof test>;

/** Everything that an endpoint can have. */
export const VALID = {
    '/books': {
        post: async ({ api }) => ({
            pages: (await api.library.endpoint('/hours').get()).opens,
            shelf: 'A1',
        }),
        put: { format: 'digital' },
        patch: () => ({ title: 'Changed' }),
        skip: { 'GET /books lists books': 'Too slow' },
    },
    '/books/{bookId}/reviews': { parent: 5, options: { get: { query: { language: 'en' } } } },
    '/members': { item: async () => Promise.resolve(7) },
    '/letters': { allowPermanent: true, tags: ['@post'] },
    '/notes': { permissions: { list: ['librarian', 'author:own'], delete: ['librarian'] } },
    '/hours': { permissions: { get: ['librarian', 'passerby'], put: [] } },
} satisfies TLibraryData;

export const INVALID: readonly TLibraryData[] = [
    // @ts-expect-error -- no such endpoint
    { '/book': {} },
    // @ts-expect-error -- not a format of the schema
    { '/books': { post: { format: 'stone' } } },
    // @ts-expect-error -- a function has to give the same type as a value
    { '/books': { post: () => ({ pages: 'many' }) } },
    // @ts-expect-error -- a tag starts with @
    { '/books': { tags: ['books'] } },
    // @ts-expect-error -- /hours has no POST
    { '/hours': { post: {} } },
    // @ts-expect-error -- books are created by the tests, so there is none to give
    { '/books': { item: 5 } },
    // @ts-expect-error -- /books belongs to nothing
    { '/books': { parent: 5 } },
    // @ts-expect-error -- the parent is a book, whose identifier is a number
    { '/books/{bookId}/reviews': { parent: 'five' } },
    // @ts-expect-error -- not a language of the schema
    { '/books/{bookId}/reviews': { options: { get: { query: { language: 'fr' } } } } },
    // @ts-expect-error -- nobody has this name
    { '/books': { permissions: { delete: ['libarian'] } } },
    // @ts-expect-error -- a book that does not exist yet belongs to nobody
    { '/books': { permissions: { post: ['author:own'] } } },
    // @ts-expect-error -- nobody creates the opening hours
    { '/hours': { permissions: { put: ['author:own'] } } },
    // @ts-expect-error -- /hours is one thing, not a list
    { '/hours': { permissions: { list: ['librarian'] } } },
    // @ts-expect-error -- notes cannot be changed
    { '/notes': { permissions: { patch: ['librarian'] } } },
];

/** A project without identities has nobody to give permissions to. */
export const WITHOUT_IDENTITIES: TApiTestData<'library'> = {
    // @ts-expect-error -- there are no names
    '/books': { permissions: { delete: ['librarian'] } },
};

/** What the generated tests run with. */
export type TCopied = typeof TEST_DATA;
