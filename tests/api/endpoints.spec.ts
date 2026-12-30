// Endpoint clients, through a page and through the `api` fixture, against a local server.

import { createServer, type IncomingMessage } from 'node:http';
import { ApiError } from '../../src/api/index.ts';
import { registerApis, resolveApi } from '../../src/api/playwright/page-registry.ts';
import { BasePage, definePage } from '../../src/pom/index.ts';
import { TEAM_API } from './.generated/team/index.ts';
import { expect, test } from './.generated/index.ts';

const ADA = '0b9c2f0e-6c0b-4c39-9d0b-0a3a5f1c7e01';
const GRACE = '7e0f8b52-51d6-4d0f-8f0a-3f0f3f6f9d02';
const MISSING = '00000000-0000-4000-8000-000000000000';

const MEMBERS = [
    {
        uuid: ADA,
        name: 'Ada',
        role: 'admin',
        nickname: null,
        address: { city: 'London', country: 'UK' },
        tags: ['maths'],
    },
    {
        uuid: GRACE,
        name: 'Grace',
        role: 'admin',
        nickname: 'Amazing Grace',
        address: { city: 'New York', country: 'US' },
        tags: [],
    },
];
const NOTES = [
    { id: 1, text: 'first' },
    { id: 2, text: 'second' },
];

/** The method and URL of every API request, oldest first. */
const SEEN: string[] = [];

/** What the server answers a request with. */
interface IAnswer {
    readonly status: number;
    readonly body?: unknown;
}

/** Reads a JSON request body, or an empty object when there is none. */
async function bodyOf(incoming: IncomingMessage): Promise<object> {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) {
        chunks.push(Buffer.from(chunk as Uint8Array));
    }
    const text = Buffer.concat(chunks).toString('utf8');
    const parsed: unknown = text === '' ? {} : JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
}

/** Answers `/members`, ignoring the query unless it names a member that does not exist. */
function membersAnswer(method: string, body: object): IAnswer {
    if (method === 'OPTIONS') {
        return { status: 204 };
    }
    return method === 'POST'
        ? { status: 201, body: { ...MEMBERS[0], ...body } }
        : { status: 200, body: { members: MEMBERS, total: MEMBERS.length } };
}

/** Answers `/members/{uuid}`. */
function memberAnswer(method: string, uuid: string, body: object): IAnswer {
    const member = MEMBERS.find((candidate) => candidate.uuid === uuid);
    if (member === undefined) {
        return { status: 404, body: {} };
    }
    return method === 'DELETE'
        ? { status: 204 }
        : { status: 200, body: method === 'PUT' ? { ...member, ...body } : member };
}

/** Answers `/members/{uuid}/notes` and the notes below it. */
function notesAnswer(method: string, noteId: string | undefined, body: object): IAnswer {
    if (method === 'POST') {
        return { status: 201, body: { id: 3, ...body } };
    }
    return {
        status: 200,
        body: noteId === undefined ? NOTES : NOTES.find(({ id }) => String(id) === noteId),
    };
}

/** Routes one API request. */
async function answer(incoming: IncomingMessage, pathname: string): Promise<IAnswer> {
    const method = incoming.method ?? 'GET';
    const body = await bodyOf(incoming);
    const [, collection, uuid, notes, noteId] = pathname.split('/');
    if (collection === 'settings') {
        return { status: 200, body: { theme: 'dark', ...body } };
    }
    if (uuid === undefined) {
        return membersAnswer(method, body);
    }
    return notes === undefined
        ? memberAnswer(method, uuid, body)
        : notesAnswer(method, noteId, body);
}

const SERVER = createServer((incoming, outgoing) => {
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/') {
        outgoing.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Team</h1>');
        return;
    }
    SEEN.push(`${incoming.method ?? ''} ${incoming.url ?? ''}`);
    void answer(incoming, url.pathname).then(({ status, body }) => {
        outgoing.writeHead(status, {
            'content-type': 'application/json',
            allow: 'GET, POST',
            'x-member': url.pathname,
        });
        outgoing.end(body === undefined ? undefined : JSON.stringify(body));
    });
});

await new Promise<void>((resolve) => {
    SERVER.listen(0, '127.0.0.1', resolve);
});
const ADDRESS = SERVER.address();
if (ADDRESS === null || typeof ADDRESS === 'string') {
    throw new Error('Server has no TCP port.');
}
const ORIGIN = `http://127.0.0.1:${String(ADDRESS.port)}`;

test.use({ baseURL: ORIGIN, apiBaseUrls: { team: ORIGIN } });

test.beforeEach(() => {
    SEEN.length = 0;
});

class MembersPage extends definePage({ path: '/', api: 'team', endpoint: '/members' }) {}

test.describe('a page with an endpoint', () => {
    test('has the methods of the schema and no others', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        expect(Object.keys(api).sort()).toEqual([
            'delete',
            'filterBy',
            'get',
            'head',
            'options',
            'post',
            'put',
        ]);
    });

    test('creates, reads, replaces and deletes by uuid', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        const created = await api.post({ name: 'Ada', role: 'reader' });
        expect(created).toMatchObject({ uuid: ADA, role: 'reader' });
        expect((await api.get(created.uuid)).name).toBe('Ada');
        const replaced = await api.put(created.uuid, { name: 'Ada L.', role: 'admin' });
        expect(replaced.name).toBe('Ada L.');
        await api.delete(created.uuid);
        expect((await api.get()).total).toBe(2);
        expect(SEEN).toEqual([
            'POST /members',
            `GET /members/${ADA}`,
            `PUT /members/${ADA}`,
            `DELETE /members/${ADA}`,
            'GET /members',
        ]);
    });

    test('resolves head and options with the headers', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        expect((await api.head(ADA)).get('x-member')).toBe(`/members/${ADA}`);
        expect((await api.options()).get('allow')).toBe('GET, POST');
        await expect(api.head(MISSING)).rejects.toBeInstanceOf(ApiError);
    });

    test('rejects an unusable identifier before sending anything', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        await expect(api.delete('')).rejects.toThrow('DELETE /members/{uuid} needs a value');
        await expect(api.get('..')).rejects.toThrow('needs a value for "uuid"');
        const [lost] = MEMBERS.filter(({ name }) => name === 'Nobody');
        // @ts-expect-error -- an id that may be undefined must not list every member instead
        await expect(api.get(lost?.uuid)).rejects.toThrow('but got undefined');
        expect(SEEN).toEqual([]);
    });

    test('works on a hand-written page, by definition', async ({ web }) => {
        class ByHand extends BasePage<{ api: typeof TEAM_API; endpoint: '/settings' }> {
            public readonly path = '/';
        }
        const { api } = web.create(ByHand, { api: TEAM_API, endpoint: '/settings' });
        expect((await api.get()).theme).toBe('dark');
        expect((await api.put({ theme: 'light' })).theme).toBe('light');
        expect(Object.keys(api)).toEqual(['get', 'put']);
    });
});

test.describe('filterBy', () => {
    test('sends what the API can filter on and checks everything', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        // The server ignores the query, so only the local check can leave Ada out.
        const found = await api.filterBy({
            role: 'admin',
            nickname: 'Amazing Grace',
            address: { country: 'US' },
        });
        expect(found.map(({ name }) => name)).toEqual(['Grace']);
        expect(await api.filterBy({ nickname: null })).toHaveLength(1);
        expect(await api.filterBy({ name: 'Nobody' })).toEqual([]);
        // `nickname` has a parameter of another type, so it is not sent.
        expect(SEEN).toEqual([
            'GET /members?role=admin',
            'GET /members',
            'GET /members?name=Nobody',
        ]);
    });

    test('passes other query parameters on, such as the page', async ({ web }) => {
        const { api } = await web.open(MembersPage);
        await api.filterBy({ name: 'Ada' }, { query: { page: 2 } });
        expect(SEEN).toEqual(['GET /members?name=Ada&page=2']);
    });

    test('local sends no criteria', async ({ web }) => {
        class LocalPage extends definePage({
            path: '/',
            api: 'team',
            endpoint: '/members',
            filter: 'local',
        }) {}
        const { api } = await web.open(LocalPage);
        expect(await api.filterBy({ name: 'Ada' })).toHaveLength(1);
        expect(SEEN).toEqual(['GET /members']);
    });

    test('query trusts the API', async ({ api }) => {
        const members = api.team.endpoint('/members', { filter: 'query' });
        expect(await members.filterBy({ search: 'a', page: 1 })).toHaveLength(2);
        expect(SEEN).toEqual(['GET /members?search=a&page=1']);
    });
});

test.describe('the api fixture', () => {
    test('opens the same endpoints without a page, and reuses them', async ({ api }) => {
        const members = api.team.endpoint('/members');
        expect(await members.filterBy({ name: 'Ada' })).toHaveLength(1);
        expect(api.team.endpoint('/members')).toBe(members);
        expect(api.team.endpoint('/members', { filter: 'local' })).not.toBe(members);
    });

    test('takes the identifiers of a nested endpoint', async ({ api }) => {
        const notes = api.team.endpoint('/members/{uuid}/notes');
        expect(await notes.get(ADA)).toHaveLength(2);
        expect((await notes.get({ uuid: ADA, noteId: 2 })).text).toBe('second');
        expect((await notes.post(ADA, { text: 'third' })).id).toBe(3);
        expect(await notes.filterBy(ADA, { text: 'first' })).toEqual([{ id: 1, text: 'first' }]);
        // @ts-expect-error -- a note needs both identifiers
        await expect(notes.get({ uuid: ADA })).rejects.toThrow('needs a value for "noteId"');
    });

    test('keeps the operations, for the status and headers', async ({ api }) => {
        const { response } = await api.team.addMember({ body: { name: 'Ada', role: 'admin' } });
        expect(response.status).toBe(201);
    });
});

test('an unregistered definition keeps the settings of the test, but not its identity', ({
    page,
    request,
}) => {
    const settings = { retryOnUnauthorized: false, includeErrorBody: true };
    const credentialContext = { identity: undefined, forceRefresh: false };
    registerApis(page.context(), {
        registry: {},
        resolved: {},
        options: { ...settings, credentialContext },
        request,
    });
    const resolved = resolveApi(page, TEAM_API);
    expect(resolved.options).toEqual(settings);
    expect(resolved.request).toBe(page.request);
});

test('explains an endpoint or a filter mode that cannot be used', ({ page, web, api }) => {
    class Untyped extends BasePage<{ endpoint: string; apiUrl?: string }> {
        public readonly path = '/';
    }
    expect(() => new Untyped(page, { endpoint: '/members', apiUrl: ORIGIN })).toThrow(
        'The endpoint "/members" needs a generated API.',
    );
    class Wide extends BasePage<{ api: 'team'; endpoint: string }> {
        public readonly path = '/';
    }
    expect(() => web.create(Wide, { api: 'team', endpoint: '/nope' })).toThrow(
        'The API "team" has no endpoint "/nope". Its endpoints: "/members", "/members/{uuid}/photo", "/members/{uuid}/notes", "/changes", "/questions", "/settings".',
    );
    expect(() => web.create(Wide, { api: 'team', endpoint: '/members/{id}' })).toThrow(
        'Use "/members" and pass the identifier to its methods',
    );
    // @ts-expect-error -- not a filter mode
    expect(() => api.team.endpoint('/members', { filter: 'remote' })).toThrow(
        'Use one of "auto", "query", "local".',
    );
});
