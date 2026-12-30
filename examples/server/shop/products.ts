// What the two APIs of the shop share: the products, and who is asking.

import type { IncomingMessage } from 'node:http';

export interface IProduct {
    readonly id: number;
    readonly name: string;
    readonly price: number;
    readonly stock: number;
}

export const SESSION = 'session=demo-session';
export const TOKEN = 'demo-token';

export const PRODUCTS = new Map<number, IProduct>(
    [
        { id: 1, name: 'Mug', price: 8, stock: 12 },
        { id: 2, name: 'Kettle', price: 30, stock: 4 },
        { id: 3, name: 'Teapot', price: 18, stock: 0 },
    ].map((product) => [product.id, product]),
);

export function isShopper(request: IncomingMessage): boolean {
    return request.headers.cookie?.includes(SESSION) === true;
}

export function isAdmin(request: IncomingMessage): boolean {
    return request.headers.authorization === `Bearer ${TOKEN}`;
}
