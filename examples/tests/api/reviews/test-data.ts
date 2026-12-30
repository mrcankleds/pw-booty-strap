// Created once by pw-booty-strap. It is yours to edit and is never overwritten.
// The generated tests of the reviews API use these values instead of those from its schema.
import type { IGraphqlTestData } from 'pw-booty-strap/api';
import type { test } from '../index.js';

/** Your values, by query and mutation. A skipped test says what to add. */
export const TEST_DATA: IGraphqlTestData<'reviews', typeof test> = {
    mutation: {
        // The schema does not say which mutation deletes what this one creates, so this does.
        createReview: {
            permissions: ['admin', 'shopper'],
            undo: async ({ api, id }) => api.reviews.mutation.deleteReview({ id }),
        },
        deleteReview: {
            permissions: ['admin'],
            // Each test deletes a review of its own. One that was refused leaves it for `after`.
            args: async ({ api, after }) => {
                const [product] = await api.reviews.query.products({ id: true });
                const { id } = await api.reviews.mutation.createReview(
                    { input: { productId: product?.id ?? '', rating: 3, text: 'To be deleted' } },
                    { id: true },
                );
                after(async () => api.reviews.mutation.deleteReview.raw({ id }));
                return { id };
            },
            undo: false,
        },
    },
};
