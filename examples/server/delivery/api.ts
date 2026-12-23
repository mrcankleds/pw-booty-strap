import type { IncomingMessage, ServerResponse } from 'node:http';
import { issueToken, readBody, readFields, refuse, sendJson } from '../http.ts';

interface IParcel {
    readonly id: number;
    readonly orderId: number;
    readonly postcode: string;
    readonly status: 'ready' | 'delivered';
}

// Not called `session`, like the shop's: browsers share cookies between the ports of one host.
export const SESSION = 'courier=demo-courier';
const TOKEN = 'demo-delivery-token';

const PARCELS = new Map<number, IParcel>();
let lastParcelId = 0;

export function isCourier(request: IncomingMessage): boolean {
    return request.headers.cookie?.includes(SESSION) === true;
}

/** Couriers may see the parcels. Only services with a token may add and remove them. */
function mayCall(request: IncomingMessage): boolean {
    const isService = request.headers.authorization === `Bearer ${TOKEN}`;
    return isService || (isCourier(request) && request.method === 'GET');
}

/** What the page's button calls. The API has no such operation: only couriers deliver parcels. */
export async function markDelivered(
    request: IncomingMessage,
    response: ServerResponse,
): Promise<void> {
    const { id } = JSON.parse(await readBody(request)) as { id: number };
    const parcel = PARCELS.get(id);
    if (!isCourier(request) || parcel === undefined) {
        sendJson(response, 404, { error: 'No such parcel' });
        return;
    }
    PARCELS.set(id, { ...parcel, status: 'delivered' });
    sendJson(response, 200, PARCELS.get(id));
}

async function createParcel(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { orderId, postcode } = await readFields(request);
    const isValid =
        typeof orderId === 'number' &&
        Number.isInteger(orderId) &&
        orderId > 0 &&
        typeof postcode === 'string' &&
        /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/.test(postcode);
    if (!isValid) {
        sendJson(response, 422, { error: 'A parcel needs an order number and a full UK postcode' });
        return;
    }
    lastParcelId += 1;
    const parcel: IParcel = { id: lastParcelId, orderId, postcode, status: 'ready' };
    PARCELS.set(parcel.id, parcel);
    sendJson(response, 201, parcel);
}

function parcelById(request: IncomingMessage, response: ServerResponse, id: number): void {
    const parcel = PARCELS.get(id);
    if (parcel === undefined) {
        sendJson(response, 404, { error: 'No such parcel' });
    } else if (request.method === 'DELETE') {
        PARCELS.delete(id);
        response.writeHead(204).end();
    } else {
        sendJson(response, 200, parcel);
    }
}

export async function handleApi(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
): Promise<void> {
    const [, path, id] = /^\/api(\/parcels)(?:\/(\d+))?$/.exec(url.pathname) ?? [];
    if (url.pathname === '/oauth/token') {
        issueToken(request, response, 'delivery-tests:demo-delivery-secret', TOKEN);
    } else if (path === undefined) {
        sendJson(response, 404, { error: 'Not found' });
    } else if (!mayCall(request)) {
        refuse(response, isCourier(request));
    } else if (id !== undefined) {
        parcelById(request, response, Number(id));
    } else if (request.method === 'POST') {
        await createParcel(request, response);
    } else {
        const orderId = url.searchParams.get('orderId');
        const all = [...PARCELS.values()];
        sendJson(
            response,
            200,
            orderId === null ? all : all.filter((parcel) => parcel.orderId === Number(orderId)),
        );
    }
}
