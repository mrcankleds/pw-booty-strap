// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the shop API use these values instead of those from its schema.
import type { TApiTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'shop', typeof test> = {
    '/products': {
        // Everybody may see the products, so nothing is said about `list` and `get`.
        permissions: { post: ['admin'], put: ['admin'], patch: ['admin'], delete: ['admin'] },
    },
    '/products/{id}/photo': { permissions: { put: ['admin'] } },
};
