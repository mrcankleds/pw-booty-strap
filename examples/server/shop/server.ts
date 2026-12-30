// Kettle & Co: a small demo shop for the examples to test, so they run offline.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { readBody, redirect, sendPage, serve } from '../http.ts';
import { handleApi } from './api.ts';
import { SESSION } from './products.ts';

const page = (name: string): URL => new URL(`${name}.html`, import.meta.url);

async function signIn(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const form = new URLSearchParams(await readBody(request));
    const valid =
        form.get('email') === 'sam@example.com' && form.get('password') === 'demo-password';
    if (!valid) {
        await sendPage(response, page('login'), 401);
        return;
    }
    // Only known paths, so that `next` cannot send people to another site.
    const next = url.searchParams.get('next') === '/checkout' ? '/checkout' : '/';
    redirect(response, next, { 'set-cookie': `${SESSION}; HttpOnly; SameSite=Lax; Path=/` });
}

serve(
    4173,
    {
        'GET /': async (_request, response) => sendPage(response, page('shop')),
        'GET /login': async (_request, response) => sendPage(response, page('login')),
        'POST /login': signIn,
        'GET /checkout': async (request, response) => {
            if (request.headers.cookie?.includes(SESSION) === true) {
                await sendPage(response, page('checkout'));
            } else {
                redirect(response, '/login?next=/checkout');
            }
        },
    },
    handleApi,
);
