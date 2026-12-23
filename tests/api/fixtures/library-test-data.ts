// What a user of the library API would write in `test-data.ts`. `generate-fixture.ts` copies it there.
import type { TApiTestData } from 'pw-booty-strap/api';
import type { test } from '../.generated/crud/api/index.ts';

/** Your values, by endpoint. */
export const TEST_DATA: TApiTestData<'library', typeof test> = {
    '/books': {
        post: async ({ api }) => ({
            pages: 70 + (await api.library.endpoint('/hours').get()).opens,
        }),
        skip: { 'POST /books with format as an object is refused': 'Known bug 123' },
        permissions: {
            post: ['librarian', 'author'],
            put: ['librarian', 'author:own'],
            patch: ['librarian', 'author:own'],
            delete: ['librarian', 'author:own'],
        },
    },
    '/hours': { tags: ['@opening-hours'], permissions: { put: ['librarian'] } },
    '/notes': {
        permissions: {
            list: ['librarian', 'author:own'],
            get: ['librarian', 'author:own'],
            post: ['librarian', 'author'],
        },
    },
};
