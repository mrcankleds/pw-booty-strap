import { text } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import { ApiClient } from '../../src/pom/index.ts';
import { startServer } from '../../src/lib/testing/start-server.ts';

test('ApiClient sends each method with its path and body', async ({ request }) => {
    const { origin, close } = await startServer((incoming, response) => {
        void text(incoming).then((body) => {
            response.end(`${incoming.method ?? ''} ${incoming.url ?? ''} ${body}`);
        });
    });
    const api = new ApiClient(request, `${origin}/v1/`);
    const sent = { data: 'x' };
    try {
        const answers = [
            await api.get('/users/1'),
            await api.post('users', sent),
            await api.put('/users/1', sent),
            await api.patch('/users/1', sent),
            await api.delete('/users/1'),
        ];

        expect(await Promise.all(answers.map(async (answer) => answer.text()))).toEqual([
            'GET /v1/users/1 ',
            'POST /v1/users x',
            'PUT /v1/users/1 x',
            'PATCH /v1/users/1 x',
            'DELETE /v1/users/1 ',
        ]);
    } finally {
        await close();
    }
});
