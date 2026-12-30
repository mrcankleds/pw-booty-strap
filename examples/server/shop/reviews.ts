// The GraphQL API of the shop: what customers think of the products.

import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildSchema, graphql, GraphQLError } from 'graphql';
import { readFields, sendJson } from '../http.ts';
import { isAdmin, isShopper, PRODUCTS, type IProduct } from './products.ts';

interface IReview {
    readonly id: string;
    readonly productId: number;
    readonly rating: number;
    readonly text: string;
}

const SCHEMA = buildSchema(
    readFileSync(new URL('../../reviews-api.graphql', import.meta.url), 'utf8'),
);
const EUROS_IN_A_POUND = 1.15;

const REVIEWS = new Map<string, IReview>(
    [
        { id: '1', productId: 1, rating: 5, text: 'Keeps the tea warm' },
        { id: '2', productId: 1, rating: 4, text: 'A good mug, but small' },
        { id: '3', productId: 2, rating: 2, text: 'Too loud' },
    ].map((review) => [review.id, review]),
);
let lastReviewId = 3;

/** An error with a code, which is how a GraphQL API says what kind it is. */
function failure(code: string, message: string): GraphQLError {
    return new GraphQLError(message, { extensions: { code } });
}

function reviewView(review: IReview): object {
    return {
        __typename: 'Review',
        ...review,
        product: () => {
            const product = PRODUCTS.get(review.productId);
            return product === undefined ? null : productView(product);
        },
    };
}

function productView(product: IProduct): object {
    return {
        __typename: 'Product',
        id: String(product.id),
        name: product.name,
        price: ({ currency }: { currency: string }) =>
            currency === 'EUR'
                ? Math.round(product.price * EUROS_IN_A_POUND * 100) / 100
                : product.price,
        reviews: () =>
            [...REVIEWS.values()]
                .filter(({ productId }) => productId === product.id)
                .map(reviewView),
    };
}

/** One page of the reviews. The cursor of each is its identifier. */
function reviewPage(options: { productId?: string; first: number; after?: string }): object {
    const { productId, first, after } = options;
    const all = [...REVIEWS.values()].filter(
        (review) => productId === undefined || String(review.productId) === productId,
    );
    const rest = all.slice(all.findIndex(({ id }) => id === after) + 1);
    const page = rest.slice(0, first);
    return {
        edges: page.map((review) => ({ cursor: review.id, node: reviewView(review) })),
        pageInfo: { endCursor: page.at(-1)?.id ?? null, hasNextPage: rest.length > page.length },
    };
}

/** What each query and mutation does, for whoever sent the request. */
function resolversFor(request: IncomingMessage): object {
    const requireSignIn = (): void => {
        if (!isAdmin(request) && !isShopper(request)) {
            throw failure('UNAUTHENTICATED', 'Sign in first');
        }
    };
    return {
        products: () => [...PRODUCTS.values()].map(productView),
        review: ({ id }: { id: string }) => {
            const review = REVIEWS.get(id);
            return review === undefined ? null : reviewView(review);
        },
        reviews: reviewPage,
        search: ({ text }: { text: string }) => {
            const holds = (value: string): boolean =>
                value.toLowerCase().includes(text.toLowerCase());
            return [
                ...[...PRODUCTS.values()].filter(({ name }) => holds(name)).map(productView),
                ...[...REVIEWS.values()].filter((review) => holds(review.text)).map(reviewView),
            ];
        },
        createReview: ({
            input,
        }: {
            input: { productId: string; rating: number; text: string };
        }) => {
            requireSignIn();
            const productId = Number(input.productId);
            if (!PRODUCTS.has(productId) || input.rating < 1 || input.rating > 5) {
                throw failure(
                    'BAD_USER_INPUT',
                    'A review needs a product, and a rating from 1 to 5',
                );
            }
            lastReviewId += 1;
            const review = { ...input, id: String(lastReviewId), productId };
            REVIEWS.set(review.id, review);
            return reviewView(review);
        },
        deleteReview: ({ id }: { id: string }) => {
            requireSignIn();
            if (!isAdmin(request)) {
                throw failure('FORBIDDEN', 'Only an administrator can delete a review');
            }
            return REVIEWS.delete(id);
        },
    };
}

/** Answers a GraphQL request. */
export async function handleGraphql(
    request: IncomingMessage,
    response: ServerResponse,
): Promise<void> {
    const { query, variables } = await readFields(request);
    const answer = await graphql({
        schema: SCHEMA,
        source: String(query),
        rootValue: resolversFor(request),
        variableValues: typeof variables === 'object' && variables !== null ? { ...variables } : {},
    });
    sendJson(response, 200, answer);
}
