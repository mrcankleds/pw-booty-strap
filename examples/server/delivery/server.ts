// Swift Parcels: the demo delivery company, a second site with its own API and sign-in.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { readBody, redirect, sendPage, serve } from '../http.ts';
import { handleApi, isCourier, markDelivered, SESSION } from './api.ts';

const page = (name: string): URL => new URL(`${name}.html`, import.meta.url);

async function signIn(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const form = new URLSearchParams(await readBody(request));
    if (form.get('courier') === 'C-204' && form.get('pin') === '4821') {
        redirect(response, '/', { 'set-cookie': `${SESSION}; HttpOnly; SameSite=Lax; Path=/` });
    } else {
        await sendPage(response, page('login'), 401);
    }
}

serve(
    4174,
    {
        'GET /': async (request, response) => {
            if (isCourier(request)) {
                await sendPage(response, page('parcels'));
            } else {
                redirect(response, '/login');
            }
        },
        'GET /login': async (_request, response) => sendPage(response, page('login')),
        'POST /login': signIn,
        'POST /delivered': markDelivered,
    },
    handleApi,
);
