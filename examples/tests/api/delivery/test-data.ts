// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the delivery API use these values instead of those from its schema.
import { uniqueNumber, type TApiTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by endpoint. A skipped test says what to add. */
export const TEST_DATA: TApiTestData<'delivery', typeof test> = {
    '/parcels': {
        // A parcel belongs to an order of the shop. The delivery site accepts any order number.
        post: () => ({ orderId: uniqueNumber() }),
        permissions: {
            list: ['admin', 'courier'],
            get: ['admin', 'courier'],
            post: ['admin'],
            delete: ['admin'],
        },
    },
    '/parcels/{id}/proof': { permissions: { get: ['admin', 'courier'], put: ['admin'] } },
};
