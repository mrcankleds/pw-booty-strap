// Files, sent and received through the typed client, against a local server.

import { createServer } from 'node:http';
import { buffer } from 'node:stream/consumers';
import { expect, test } from './.generated/index.ts';

const ADA = '0b9c2f0e-6c0b-4c39-9d0b-0a3a5f1c7e01';
/** Bytes that are not text in any encoding that a client could guess. */
const PHOTO = Uint8Array.from([0xff, 0xd8, 0x00, 0x0d, 0x0a, 0xfe]);

/** The fields of the last form that the server received. */
let received = new Map<string, unknown>();

/** Reads a file. */
async function bytesOf(file: unknown): Promise<Uint8Array> {
    if (!(file instanceof Blob)) {
        throw new Error('This is not a file.');
    }
    return new Uint8Array(await file.arrayBuffer());
}

const SERVER = createServer((incoming, outgoing) => {
    if (incoming.method === 'GET') {
        outgoing.writeHead(200, { 'content-type': 'application/octet-stream' }).end(PHOTO);
        return;
    }
    void buffer(incoming).then(async (body) => {
        const headers = { 'content-type': incoming.headers['content-type'] ?? '' };
        const form = await new Response(new Uint8Array(body), { headers }).formData();
        received = new Map(form.entries());
        outgoing.writeHead(204).end();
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

test.use({ apiBaseUrls: { team: `http://127.0.0.1:${String(ADDRESS.port)}` } });

test('a file arrives with its name, its type and every byte', async ({ api }) => {
    const file = new File([PHOTO], 'ada.jpg', { type: 'image/jpeg' });

    await api.team.savePhoto({ path: { uuid: ADA }, body: { file, caption: 'Ada' } });

    const sent = received.get('file');
    expect(sent).toMatchObject({ name: 'ada.jpg', type: 'image/jpeg' });
    expect(await bytesOf(sent)).toEqual(PHOTO);
    expect(received.get('caption')).toBe('Ada');
});

test('an answer that is a file is a Blob with every byte', async ({ api }) => {
    const { data } = await api.team.getPhoto({ path: { uuid: ADA } });

    expect(data).toBeInstanceOf(Blob);
    expect(await bytesOf(data)).toEqual(PHOTO);
});
