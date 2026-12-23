import type { IncomingMessage, ServerResponse } from 'node:http';
import { issueToken, readFields, refuse, sendJson } from '../http.ts';

interface IProduct {
    readonly id: number;
    readonly name: string;
    readonly price: number;
    readonly stock: number;
}

export const SESSION = 'session=demo-session';
const TOKEN = 'demo-token';

/** The delivery company's API, and the token it gave the shop. */
const DELIVERY = {
    url: `${process.env['DELIVERY_URL'] ?? 'http://127.0.0.1:4174'}/api/parcels`,
    authorization: 'Bearer demo-delivery-token',
};

const PRODUCTS = new Map<number, IProduct>(
    [
        { id: 1, name: 'Mug', price: 8, stock: 12 },
        { id: 2, name: 'Kettle', price: 30, stock: 4 },
        { id: 3, name: 'Teapot', price: 18, stock: 0 },
    ].map((product) => [product.id, product]),
);
let lastProductId = 3;
let lastOrderId = 1000;

/** Whether the fields of a request keep to the rules in shop-api.yaml. */
function isProductDetails(
    fields: Partial<Record<keyof IProduct, unknown>>,
): fields is Omit<IProduct, 'id'> {
    const { name, price, stock } = fields;
    const isNamed = typeof name === 'string' && name.trim() !== '' && name.length <= 80;
    return (
        isNamed &&
        typeof price === 'number' &&
        price > 0 &&
        Number.isInteger(stock) &&
        Number(stock) >= 0
    );
}

/** Stores the product in the request's body, or answers 422 when its details are wrong. */
async function saveProduct(
    request: IncomingMessage,
    response: ServerResponse,
    current?: IProduct,
): Promise<void> {
    const body = await readFields(request);
    // A PATCH leaves out what stays the same.
    const details = request.method === 'PATCH' ? { ...current, ...body } : body;
    if (!isProductDetails(details)) {
        sendJson(response, 422, { error: 'A product needs a name, a price and a stock level' });
        return;
    }
    if (current === undefined) {
        lastProductId += 1;
    }
    const { name, price, stock } = details;
    const product = { id: current?.id ?? lastProductId, name, price, stock };
    PRODUCTS.set(product.id, product);
    sendJson(response, current === undefined ? 201 : 200, product);
}

async function createOrder(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readFields(request);
    const postcode = String(body['postcode']).trim().toUpperCase();
    if (!/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/.test(postcode)) {
        sendJson(response, 422, { error: 'Enter a full UK postcode' });
        return;
    }
    lastOrderId += 1;
    const orderId = lastOrderId;
    // Every order becomes a parcel at the delivery company.
    await fetch(DELIVERY.url, {
        method: 'POST',
        headers: { authorization: DELIVERY.authorization },
        body: JSON.stringify({ orderId, postcode }),
    });
    sendJson(response, 201, { id: orderId });
}

async function productById(
    request: IncomingMessage,
    response: ServerResponse,
    id: number,
): Promise<void> {
    const product = PRODUCTS.get(id);
    if (product === undefined) {
        sendJson(response, 404, { error: 'No such product' });
    } else if (request.method === 'DELETE') {
        PRODUCTS.delete(id);
        response.writeHead(204).end();
    } else if (request.method === 'PUT' || request.method === 'PATCH') {
        await saveProduct(request, response, product);
    } else {
        sendJson(response, 200, product);
    }
}

function isShopper(request: IncomingMessage): boolean {
    return request.headers.cookie?.includes(SESSION) === true;
}

async function orders(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (isShopper(request)) {
        await createOrder(request, response);
    } else {
        sendJson(response, 401, { error: 'Sign in to order' });
    }
}

async function products(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
): Promise<void> {
    const [, id] = /^\/api\/products\/(\d+)$/.exec(url.pathname) ?? [];
    const name = url.searchParams.get('name');
    // Anyone may read the catalogue; only an administrator may change it.
    if (request.method !== 'GET' && request.headers.authorization !== `Bearer ${TOKEN}`) {
        refuse(response, isShopper(request));
    } else if (id !== undefined) {
        await productById(request, response, Number(id));
    } else if (request.method === 'POST') {
        await saveProduct(request, response);
    } else {
        const all = [...PRODUCTS.values()];
        sendJson(response, 200, name === null ? all : all.filter((item) => item.name === name));
    }
}

export async function handleApi(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
): Promise<void> {
    if (url.pathname === '/oauth/token') {
        issueToken(request, response, 'shop-tests:demo-secret', TOKEN);
    } else if (url.pathname === '/api/orders') {
        await orders(request, response);
    } else if (url.pathname.startsWith('/api/products')) {
        await products(request, response, url);
    } else {
        sendJson(response, 404, { error: 'Not found' });
    }
}
