// Tests of a GraphQL API: ask for the fields that you need, and the answer has just those.

import { GraphqlError } from 'pw-booty-strap/api';
import { expect, test } from './fixtures.js';
import { TAGS } from './tags.js';

test.describe('Reviews API', { tag: [TAGS.layer.api] }, () => {
    test('a shopper can review a product', async ({ api, apiAs }) => {
        const [mug] = await api.reviews.query.products({ id: true, name: true });

        const review = await apiAs('shopper').reviews.mutation.createReview(
            { input: { productId: mug?.id ?? '', rating: 5, text: 'Survived the dishwasher' } },
            { id: true, rating: true, product: { name: true } },
        );
        await api.reviews.mutation.deleteReview({ id: review.id });

        expect(review).toMatchObject({ rating: 5, product: { name: mug?.name } });
    });

    test('a price can be in another currency', async ({ api }) => {
        const inPounds = await api.reviews.query.products({ price: true });

        // The arguments of a field inside the selection go under `$`.
        const inEuros = await api.reviews.query.products({ price: { $: { currency: 'EUR' } } });

        expect(inEuros[0]?.price).toBeGreaterThan(inPounds[0]?.price ?? Infinity);
    });

    test('a search finds products and reviews', async ({ api }) => {
        const found = await api.reviews.query.search(
            { text: 'mug' },
            // What to ask for depends on what was found.
            { $on: { Product: { name: true }, Review: { text: true } } },
        );

        expect(found).toContainEqual({ __typename: 'Product', name: 'Mug' });
        expect(found).toContainEqual({ __typename: 'Review', text: 'A good mug, but small' });
    });

    test('the second page starts where the first one ends', async ({ api }) => {
        const page = { edges: { node: { id: true } }, pageInfo: { endCursor: true } } as const;
        const first = await api.reviews.query.reviews({ first: 1 }, page);

        const second = await api.reviews.query.reviews(
            { first: 1, after: first.pageInfo.endCursor },
            page,
        );

        expect(second.edges).toHaveLength(1);
        expect(second.edges).not.toEqual(first.edges);
    });

    test('a shopper cannot delete a review', { tag: [TAGS.security.auth] }, async ({ apiAs }) => {
        const refused = apiAs('shopper').reviews.mutation.deleteReview({ id: '1' });

        await expect(refused).rejects.toBeInstanceOf(GraphqlError);
        await expect(refused).rejects.toMatchObject({ errors: [{ code: 'FORBIDDEN' }] });
    });
});
