// What the two demo sites share. None of `server/` is part of the toolkit: your own applications
// take its place.

import { readFile } from 'node:fs/promises';
import {
    createServer,
    type IncomingMessage,
    type OutgoingHttpHeaders,
    type ServerResponse,
} from 'node:http';

export type THandler = (
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
) => Promise<void>;

async function readBytes(request: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
        chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
}

export async function readBody(request: IncomingMessage): Promise<string> {
    return (await readBytes(request)).toString('utf8');
}

/** Reads a form, with its files. */
export async function readForm(request: IncomingMessage): Promise<FormData> {
    const headers = { 'content-type': request.headers['content-type'] ?? '' };
    return new Response(new Uint8Array(await readBytes(request)), { headers }).formData();
}

/** Reads a JSON object, or nothing when the body is something else. */
export async function readFields(
    request: IncomingMessage,
): Promise<Partial<Record<string, unknown>>> {
    const body: unknown = JSON.parse(await readBody(request));
    return typeof body === 'object' && body !== null ? { ...body } : {};
}

export function sendJson(response: ServerResponse, status: number, body?: unknown): void {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(body === undefined ? undefined : JSON.stringify(body));
}

/** Refuses a request: `403` for somebody who is signed in, and `401` for a stranger. */
export function refuse(response: ServerResponse, isSignedIn: boolean): void {
    if (isSignedIn) {
        sendJson(response, 403, { error: 'You may not do this' });
    } else {
        sendJson(response, 401, { error: 'Sign in first' });
    }
}

export async function sendPage(response: ServerResponse, file: URL, status = 200): Promise<void> {
    const html = await readFile(file, 'utf8');
    response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
}

export function redirect(
    response: ServerResponse,
    location: string,
    headers: OutgoingHttpHeaders = {},
): void {
    response.writeHead(303, { location, ...headers });
    response.end();
}

/** Answers an OAuth 2 client credentials request with `token`, if the client is the known one. */
export function issueToken(
    request: IncomingMessage,
    response: ServerResponse,
    client: string,
    token: string,
): void {
    const expected = `Basic ${Buffer.from(client).toString('base64')}`;
    if (request.headers.authorization === expected) {
        sendJson(response, 200, { access_token: token, token_type: 'Bearer', expires_in: 3600 });
    } else {
        sendJson(response, 401, { error: 'invalid_client' });
    }
}

/** Starts a site that answers each `"METHOD /path"` with its handler, and the rest with `other`. */
export function serve(
    port: number,
    routes: Partial<Record<string, THandler>>,
    other: THandler,
): void {
    createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        const handler = routes[`${request.method ?? ''} ${url.pathname}`] ?? other;
        handler(request, response, url).catch(() => {
            sendJson(response, 400, { error: 'Bad request' });
        });
    }).listen(port, '127.0.0.1');
}
