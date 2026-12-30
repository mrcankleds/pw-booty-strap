// Streams, read through the typed client while they arrive, against a local server.

import { createServer, type ServerResponse } from 'node:http';
import { json } from 'node:stream/consumers';
import { expect, test } from './.generated/index.ts';

const ADA = {
    uuid: '0b9c2f0e-6c0b-4c39-9d0b-0a3a5f1c7e01',
    name: 'Ada',
    role: 'admin',
    address: { city: 'London', country: 'GB' },
    tags: [],
} as const;

/** The connections that are open. */
const OPEN = new Set<ServerResponse>();
/** The cookies of the last request for a stream. */
let cookies: string | undefined;

/** Tells everybody who listens that somebody joined. */
function join(name: string): void {
    for (const outgoing of OPEN) {
        outgoing.write(`event: joined\ndata: ${JSON.stringify({ ...ADA, name })}\n\n`);
    }
}

/** Reads names until one of them comes. */
async function namesUntil(
    last: string,
    stream: AsyncIterable<{ readonly data: { readonly name: string } }>,
): Promise<readonly string[]> {
    const names: string[] = [];
    for await (const { data } of stream) {
        names.push(data.name);
        if (data.name === last) {
            break;
        }
    }
    return names;
}

const SERVER = createServer((incoming, outgoing) => {
    if (incoming.url === '/changes') {
        outgoing.writeHead(200, { 'content-type': 'text/event-stream' });
        outgoing.write(': welcome\n\n');
        cookies = incoming.headers.cookie;
        OPEN.add(outgoing);
        outgoing.on('close', () => OPEN.delete(outgoing));
        return;
    }
    if (incoming.url === '/sign-in') {
        outgoing.writeHead(204, { 'set-cookie': 'session=ada' }).end();
        return;
    }
    void json(incoming).then((body) => {
        const isStream = typeof body === 'object' && body !== null && 'stream' in body;
        outgoing.setHeader('content-type', isStream ? 'text/event-stream' : 'application/json');
        outgoing.end(isStream ? 'data: Forty\n\ndata: two\n\n' : '"Forty two"');
    });
});
await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
SERVER.unref();
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;

test.use({ apiBaseUrls: { team: ORIGIN } });

test.afterEach(async () => {
    // Every way to stop reading closes the connection.
    await expect.poll(() => OPEN.size).toBe(0);
});

test('an event arrives while the connection is open', async ({ api }) => {
    const joined = api.team
        .endpoint('/changes')
        .get.stream()
        .find(({ data }) => data.name === 'Grace');
    await expect.poll(() => OPEN.size).toBe(1);

    join('Ada');
    join('Grace');

    expect(await joined).toMatchObject({ event: 'joined', data: { name: 'Grace', role: 'admin' } });
});

test('a loop reads until the test leaves it', async ({ api }) => {
    setTimeout(() => {
        ['Ada', 'Grace', 'Joan'].forEach(join);
    }, 100);

    expect(await namesUntil('Grace', api.team.watchMembers.stream())).toEqual(['Ada', 'Grace']);
});

test('a stream has the cookies of the test', async ({ api, request }) => {
    await request.get(`${ORIGIN}/sign-in`);

    await api.team.endpoint('/changes').get.stream().take(0);

    expect(cookies).toBe('session=ada');
});

test('an operation that can do both answers at once, or as a stream', async ({ api }) => {
    const questions = api.team.endpoint('/questions');
    const question = 'What is it?';

    expect(await questions.post({ question })).toBe('Forty two');

    const parts = await questions.post.stream({ question, stream: true }).take(9);
    expect(parts.map(({ data }) => data)).toEqual(['Forty', 'two']);
});

test('a stream that a test stops waiting for is closed', async ({ api }) => {
    const signal = AbortSignal.timeout(200);

    await expect(api.team.watchMembers.stream({ signal }).take(1)).rejects.toThrow(/timeout/u);
});
