import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as playwrightTest } from '@playwright/test';
import { keepRunningSettings } from '../../../lib/settings/index.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import type { IApiDefinition, ITestDataFixtures } from '../../types/index.ts';
import type { ITestIdentities } from './Permissions.ts';
import { pick } from '../pick.ts';
import { sampleFile } from './sample-file.ts';
import { TestData } from './TestData.ts';
import { textOfLength, uniqueNumber, uniqueText } from './unique-values.ts';

const operation = (method: string, path: string) => ({ method, path });
const DEFINITION = {
    slug: 'library',
    endpoints: {
        '/books': { methods: { delete: { item: 'deleteBook' } } },
        '/books/{bookId}/reviews': { methods: { delete: { item: 'deleteReview' } } },
        '/letters': { methods: {} },
    },
    operations: {
        addBook: operation('POST', '/books'),
        deleteBook: operation('DELETE', '/books/{bookId}'),
        addReview: operation('POST', '/books/{bookId}/reviews'),
        deleteReview: operation('DELETE', '/books/{bookId}/reviews/{reviewId}'),
        sendLetter: operation('POST', '/letters'),
    },
} as unknown as Pick<IApiDefinition, 'endpoints' | 'operations' | 'slug'>;

/** What `skip` was called with, and the running test. */
const skip = mock<(condition: boolean, reason: string) => void>(() => undefined);
/** What the running test's time limit was set to. */
const setTimeout = mock<(timeout: number) => void>(() => undefined);
/** What the POST received, and what it answers with. */
const withResponse = mock<(...args: unknown[]) => Promise<{ data: unknown; response: Response }>>(
    async () => Promise.resolve({ data: { id: 5 }, response: new Response() }),
);
const FIXTURES = {
    api: { library: { endpoint: () => ({ post: { withResponse } }) } },
} as unknown as ITestDataFixtures;

beforeEach(() => {
    spyOn(playwrightTest, 'info').mockReturnValue({
        title: 'GET /books lists books',
        skip,
        timeout: 30_000,
        setTimeout,
    } as unknown as ReturnType<typeof playwrightTest.info>);
});
afterEach(() => {
    mock.restore();
    keepRunningSettings({});
    skip.mockClear();
    withResponse.mockClear();
});

/** Creates test data from what a user's `test-data.ts` says. */
const dataWith = (given: Readonly<Record<string, unknown>>): TestData =>
    new TestData(DEFINITION, given);

describe('unique values', () => {
    test('end differently each time, before the @ of an address', () => {
        expect(uniqueText('Tea')).toMatch(/^Tea-[\da-f]{8}$/u);
        expect(uniqueText('Tea')).not.toBe(uniqueText('Tea'));
        expect(uniqueText('test@example.com')).toMatch(/^test-[\da-f]{8}@example\.com$/u);
    });

    test.each([0, 1, 7, 8, 9, 10, 80])('have an exact length: %d', (length) => {
        expect(textOfLength(length)).toHaveLength(length);
    });

    test('keep to the longest length', () => {
        expect(uniqueText('A long name', 12)).toMatch(/^A l-[\da-f]{8}$/u);
        expect(uniqueText('A long name', 4)).toMatch(/^[\da-f]{4}$/u);
    });

    test('are whole numbers that a 32-bit column holds', () => {
        const value = uniqueNumber();
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1_000_000);
        expect(value).toBeLessThan(2 ** 31);
    });

    test('pick keeps the named fields of an object', () => {
        expect(pick({ a: 1, b: 2 }, 'a', 'c')).toEqual({ a: 1 });
        expect(pick(undefined, 'a')).toEqual({});
    });
});

describe('body', () => {
    const sample = () => ({ title: 'Tea', pages: 1 });

    test("puts the user's values over those of the schema", async () => {
        const data = dataWith({ '/books': { post: async () => Promise.resolve({ pages: 9 }) } });
        expect(await data.body('/books', 'post', sample)(FIXTURES)).toEqual({
            title: 'Tea',
            pages: 9,
        });
    });

    test('takes a file as one value', async () => {
        const file = new File(['mine'], 'mine.txt');
        const data = dataWith({ '/books': { post: file } });
        expect(await data.body('/books', 'post', () => sampleFile())(FIXTURES)).toBe(file);
    });

    test('uses the values of the POST for a PUT, but only its own fields', async () => {
        const data = dataWith({ '/books': { post: { pages: 9, secret: 1, shelf: 'A1' } } });
        const body = await data.body('/books', 'put', sample, ['shelf'])(FIXTURES);
        expect(body).toEqual({ title: 'Tea', pages: 9, shelf: 'A1' });
        const own = dataWith({ '/books': { post: { pages: 9 }, put: { title: 'Mint' } } });
        expect(await own.body('/books', 'put', sample)(FIXTURES)).toEqual({
            title: 'Mint',
            pages: 1,
        });
    });

    test('skips the test, naming the field that the user has to give', async () => {
        const making = dataWith({}).body('/books', 'post', sample, ['shelf'])(FIXTURES);
        await expect(making).rejects.toThrow(
            "The schema does not say what a valid shelf looks like. Add `'/books': { post: { shelf: … } }` to test-data.ts of the library API.",
        );
    });

    test('skips the test when there is no body at all', async () => {
        await expect(dataWith({}).body('/books', 'post')(FIXTURES)).rejects.toThrow('post: …');
    });
});

test('only the record itself is created by somebody else', async () => {
    const seen: object[] = [];
    const part = async (fixtures: object): Promise<object> => {
        seen.push(fixtures);
        return Promise.resolve({});
    };
    const other = mock(withResponse);
    const make = dataWith({}).record('/books', '/books/{bookId}', {
        parent: part,
        body: part,
        options: part,
    });
    const creator = {
        library: { endpoint: () => ({ post: { withResponse: other } }) },
    } as unknown as ITestDataFixtures['api'];
    await make({ ...FIXTURES, creator });
    expect(seen).toEqual([FIXTURES, FIXTURES, FIXTURES]);
    expect(other).toHaveBeenCalledTimes(1);
});

describe('a shared record', () => {
    const create = { body: async () => Promise.resolve({ title: 'Tea' }) };

    test('gives its identifier and what it was created from', async () => {
        const book = dataWith({}).shared(
            dataWith({}).record<number>('/books', '/books/{bookId}', create),
        );
        await book.create(FIXTURES);
        expect(book.id()).toBe(5);
        expect(book.body()).toEqual({ title: 'Tea' });
        expect(book.body('title')).toBe('Tea');
        expect(book.body('data')).toBeUndefined();
        expect(withResponse).toHaveBeenCalledTimes(1);
    });

    test('is a new one each time the hook runs', async () => {
        const book = dataWith({}).shared(
            dataWith({}).record<number>('/books', '/books/{bookId}', create),
        );
        await book.create(FIXTURES);
        withResponse.mockResolvedValueOnce({ data: { id: 6 }, response: new Response() });
        await book.create(FIXTURES);
        expect(book.id()).toBe(6);
    });

    test('skips only the tests that ask for it when it cannot be made', async () => {
        const book = dataWith({}).shared(dataWith({}).record('/books', '/books/{bookId}'));
        await book.create(FIXTURES);
        expect(skip).not.toHaveBeenCalled();
        expect(() => book.id()).toThrow('The schema has no POST');
        expect(skip).toHaveBeenCalledWith(true, expect.stringContaining("'/books': { item: … }"));
    });

    test('fails the tests that ask for it with the error of the hook', async () => {
        withResponse.mockRejectedValueOnce(new Error('POST answered 500'));
        const book = dataWith({}).shared(dataWith({}).record('/books', '/books/{bookId}', create));
        await book.create(FIXTURES);
        expect(() => book.id()).toThrow('POST answered 500');
        expect(skip).not.toHaveBeenCalled();
    });

    test('says when no hook created it', () => {
        const parent = dataWith({}).shared(async () => Promise.resolve(1));
        expect(() => parent.id()).toThrow('`beforeAll`');
    });
});

describe('a value that tests put back', () => {
    const write = mock<(fixtures: unknown, body: unknown) => Promise<void>>(async () =>
        Promise.resolve(),
    );
    let stored: unknown;
    const read = async () => Promise.resolve(stored);
    const home = process.cwd();
    let root = '';
    beforeEach(async () => {
        write.mockClear();
        setTimeout.mockClear();
        stored = { theme: 'light', version: 1 };
        // The locks are in the folder that the tests run in.
        root = await mkdtemp(join(tmpdir(), 'pb-original-value-'));
        process.chdir(root);
    });
    afterEach(async () => {
        process.chdir(home);
        await removeFolder(root);
    });

    test('is not read by a second worker until the first has put it back', async () => {
        const calls = {
            read,
            write: async (_fixtures: unknown, body: object) => {
                stored = body;
                return Promise.resolve();
            },
        };
        const [first, second] = [1, 2].map(() =>
            dataWith({}).original('/settings', ['theme'], calls),
        );
        await first?.read(FIXTURES);
        stored = { theme: 'dark' };
        const waiting = second?.read(FIXTURES);
        await Bun.sleep(100);
        await first?.putBack(FIXTURES);
        await waiting;
        // Read too early, the second worker would put back `dark`.
        stored = { theme: 'blue' };
        await second?.putBack(FIXTURES);
        expect(stored).toEqual({ theme: 'light' });
        expect(await readdir(join(root, 'playwright/.clean-up/records'))).toEqual([]);
        expect(setTimeout.mock.calls.at(-2)).toEqual([0]);
        expect(setTimeout.mock.calls.at(-1)?.[0]).toBeGreaterThanOrEqual(30_090);
    });

    test('is written with only the fields that tests change', async () => {
        const original = dataWith({}).original('/settings', ['theme'], { read, write });
        await original.read(FIXTURES);
        stored = { theme: 'dark', version: 2 };
        await original.putBack(FIXTURES);
        expect(write.mock.calls).toEqual([[FIXTURES, { theme: 'light' }]]);
    });

    test('is left alone when nothing changed it', async () => {
        const original = dataWith({}).original('/settings', ['theme'], { read, write });
        await original.read(FIXTURES);
        await original.putBack(FIXTURES);
        expect(write).not.toHaveBeenCalled();
    });

    test('is left alone when it could not be read first', async () => {
        const original = dataWith({}).original('/settings', ['theme'], {
            read: async () => Promise.reject(new Error('GET answered 500')),
            write,
        });
        await expect(original.read(FIXTURES)).rejects.toThrow('GET answered 500');
        await original.putBack(FIXTURES);
        expect(write).not.toHaveBeenCalled();
        expect(await readdir(join(root, 'playwright/.clean-up/records'))).toEqual([]);
    });
});

describe('a value at a limit', () => {
    test('skips the test when another record has it already', () => {
        dataWith({}).skipIfTaken(201);
        dataWith({}).skipIfTaken(422);
        expect(skip).not.toHaveBeenCalled();
        expect(() => {
            dataWith({}).skipIfTaken(409);
        }).toThrow('another record has this value already');
    });
});

describe('tags', () => {
    test('adds the layer, the origin and those that the user gives the endpoint', () => {
        const data = dataWith({ '/books': { tags: ['@checkout', '@smoke'] } });

        expect(data.tags('/books', '@read', '@smoke')).toEqual([
            '@api',
            '@read',
            '@smoke',
            '@generated',
            '@checkout',
        ]);
        expect(data.tags('/hours', '@read')).toEqual(['@api', '@read', '@generated']);
    });
});

describe('options', () => {
    test('merges query and headers, and leaves out what is empty', async () => {
        const data = dataWith({ '/books': { options: { get: { query: { page: 2 } } } } });
        const made = data.options('/books', 'get', () => ({ query: { size: 1 }, headers: {} }));
        expect(await made(FIXTURES)).toEqual({ query: { size: 1, page: 2 } });
    });

    test('skips the test when a required parameter has no value', async () => {
        const made = dataWith({}).options('/books', 'get', () => ({ query: {}, headers: {} }), [
            'page',
        ]);
        await expect(made(FIXTURES)).rejects.toThrow('options: { get: { query: { page: … } } }');
        expect(skip).toHaveBeenCalledTimes(1);
    });
});

describe('record', () => {
    const body = async () => Promise.resolve({ title: 'Tea' });

    test('creates an item and gives its identifier', async () => {
        const id = await dataWith({}).record('/books', '/books/{bookId}', { body })(FIXTURES);
        expect(id).toBe(5);
        expect(withResponse).toHaveBeenCalledWith({ title: 'Tea' });
    });

    test.each([
        ['another resource', '/jobs/5', undefined, undefined],
        ['an item', '/api/v1/books/5', undefined, '5'],
        ['an item whose identifier is a number', '/books/5', true, 5],
        ['an item whose identifier would be rounded', '/books/9007199254740993', true, undefined],
    ])('reads a Location header that names %s', async (_name, location, isNumbered, expected) => {
        const response = new Response(null, { status: 201, headers: { location } });
        withResponse.mockResolvedValueOnce({ data: undefined, response });
        const parts = isNumbered === undefined ? { body } : { body, isNumbered };
        const making = dataWith({}).record('/books', '/books/{bookId}', parts)(FIXTURES);
        if (location.startsWith('/jobs')) {
            await expect(making).rejects.toThrow('does not answer with the identifier');
        } else {
            expect(await making).toBe(expected ?? '9007199254740993');
        }
    });

    test.each([
        ['a number', true, '5', 5],
        ['text', false, 5, '5'],
        ['a number, but it would be another one', true, '005', '005'],
        ['a number, which it is already', true, 5, 5],
        ['whatever the API gives', undefined, '5', '5'],
    ])('gives an identifier as %s', async (_name, isNumbered, given, expected) => {
        withResponse.mockResolvedValueOnce({
            data: { data: { type: 'books', id: given } },
            response: new Response(null, { headers: { location: `/books/${String(given)}` } }),
        });
        const parts = isNumbered === undefined ? { body } : { body, isNumbered };
        const id = await dataWith({}).record('/books', '/books/{bookId}', parts)(FIXTURES);
        expect(id).toBe(expected);
    });

    test('gives a wrapped item its own identifier, unless there is no item', () => {
        const sent = { data: { type: 'books', id: 'any' }, meta: 1 };
        const own = { id: '5' };
        expect(dataWith({}).withOwnId(sent, 'data', own)).toEqual({
            data: { type: 'books', id: '5' },
            meta: 1,
        });
        expect(sent.data.id).toBe('any');
        const broken = { data: 'text' };
        expect(dataWith({}).withOwnId(broken, 'data', own)).toBe(broken);
    });

    test('never works with a record that the new one only refers to', async () => {
        const data = { id: 6, quantity: 2, item: { id: 5 } };
        withResponse.mockResolvedValueOnce({ data, response: new Response() });
        const id = await dataWith({}).record('/books', '/books/{bookId}', { body })(FIXTURES);
        expect(id).toBe(6);
    });

    test('creates the parent first, and gives both identifiers', async () => {
        const headers = { location: '/books/7/reviews/r%201' };
        withResponse.mockResolvedValueOnce({
            data: undefined,
            response: new Response(null, { headers }),
        });
        const record = dataWith({}).record(
            '/books/{bookId}/reviews',
            '/books/{bookId}/reviews/{reviewId}',
            { body, parent: async () => Promise.resolve(7) },
        );
        expect(await record(FIXTURES)).toEqual({ bookId: 7, reviewId: 'r 1' });
        expect(withResponse).toHaveBeenCalledWith(7, { title: 'Tea' });
    });

    test("uses the user's own item when the schema has no POST", async () => {
        const record = dataWith({ '/members': { item: 7 } }).record('/members', '/members/{id}');
        expect(await record(FIXTURES)).toBe(7);
        await expect(dataWith({}).record('/members', '/members/{id}')(FIXTURES)).rejects.toThrow(
            "Add `'/members': { item: … }`",
        );
    });

    test('creates nothing that clean-up cannot delete, unless that is allowed', async () => {
        const letters = async (data: TestData) =>
            data.record('/letters', '/letters/{id}', { body })(FIXTURES);
        await expect(letters(dataWith({}))).rejects.toThrow('allowPermanent: true');
        expect(withResponse).not.toHaveBeenCalled();
        expect(await letters(dataWith({ '/letters': { allowPermanent: true } }))).toBe(5);
    });

    test.each([
        ['every API', { apiOptions: { allowPermanent: true } }, {}, true],
        ['this API', { api: { library: { allowPermanent: true } } }, {}, true],
        ['another API', { api: { shop: { allowPermanent: true } } }, {}, false],
        [
            'every API but this one',
            { apiOptions: { allowPermanent: true }, api: { library: { allowPermanent: false } } },
            {},
            false,
        ],
        [
            'every API, but not this endpoint',
            { apiOptions: { allowPermanent: true } },
            { '/letters': { allowPermanent: false } },
            false,
        ],
        ['a value that is not `true`', { apiOptions: { allowPermanent: 'true' } }, {}, false],
    ])('follows a config that allows it for %s', (_name, settings, given, isAllowed) => {
        keepRunningSettings(settings);
        const checking = (): void => {
            dataWith(given).skipUnlessAllowed('/letters');
        };
        if (isAllowed) {
            expect(checking).not.toThrow();
        } else {
            expect(checking).toThrow('allowPermanent: true');
        }
    });

    test('skips the test when the answer does not identify the item', async () => {
        withResponse.mockResolvedValueOnce({ data: {}, response: new Response() });
        const record = dataWith({}).record('/books', '/books/{bookId}', { body });
        await expect(record(FIXTURES)).rejects.toThrow('does not answer with the identifier');
    });

    test('says so when the test has no such API', async () => {
        const record = dataWith({}).record('/books', '/books/{bookId}', { body });
        const none = { api: {} } as unknown as ITestDataFixtures;
        await expect(record(none)).rejects.toThrow('The test has no `api.library`.');
    });
});

describe('createItem', () => {
    const body = async () => Promise.resolve({ title: 'Tea' });
    const get = mock(async () => Promise.resolve({ id: 5, title: 'Tea', shelf: 'A1' }));
    const fixtures = {
        api: { library: { endpoint: () => ({ get, post: { withResponse } }) } },
    } as unknown as ITestDataFixtures;

    test('reads the new item when the API can', async () => {
        const definition = {
            ...DEFINITION,
            endpoints: {
                ...DEFINITION.endpoints,
                '/books/{bookId}': { methods: { get: { item: 'getBook' } } },
            },
        } as unknown as ConstructorParameters<typeof TestData>[0];
        const data = new TestData(definition, {});
        data.record('/books', '/books/{bookId}', { body });

        expect(await data.createItem('/books', fixtures)).toEqual({
            id: 5,
            title: 'Tea',
            shelf: 'A1',
        });
        expect(get).toHaveBeenCalledWith(5);
    });

    test('gives the answer to the POST when the API cannot read an item', async () => {
        const data = dataWith({});
        data.record('/books', '/books/{bookId}', { body });

        expect(await data.createItem('/books', FIXTURES)).toEqual({ id: 5 });
    });

    test('skips the test for an endpoint that creates nothing', async () => {
        await expect(dataWith({}).createItem('/hours', FIXTURES)).rejects.toThrow(
            'have no way to create an item of /hours',
        );
    });
});

describe('parent', () => {
    const endpoint = '/books/{bookId}/reviews';

    test("prefers the user's own, then creates one", async () => {
        const create = async () => Promise.resolve(3);
        expect(
            await dataWith({ [endpoint]: { parent: 8 } }).parent(endpoint, create)(FIXTURES),
        ).toBe(8);
        expect(await dataWith({}).parent(endpoint, create)(FIXTURES)).toBe(3);
        await expect(dataWith({}).parent(endpoint)(FIXTURES)).rejects.toThrow('parent: …');
    });

    test('names each identifier when there are several', async () => {
        const create = async () => Promise.resolve({ id: 1, order: 2 });
        const parent = dataWith({}).parent('/users/{userId}/orders/{orderId}/items', create);
        expect(await parent(FIXTURES)).toEqual({ userId: 1, orderId: 2 });
    });
});

describe('skipping', () => {
    test('skips a test that the user lists, with their reason', () => {
        const listed = { '/books': { skip: { 'GET /books lists books': 'Known bug 123' } } };
        expect(() => {
            dataWith(listed).skipListed();
        }).toThrow('Known bug 123');
        expect(skip).toHaveBeenCalledWith(true, 'Known bug 123');
        expect(() => {
            dataWith({ '/books': { skip: { other: 'x' } }, '/hours': {} }).skipListed();
        }).not.toThrow();
    });

    test('skips changes below a shared parent, unless they are allowed', () => {
        const checking = (settings: object) => () => {
            dataWith({ '/a/{id}/settings': settings }).skipIfParentIsShared('/a/{id}/settings');
        };
        expect(checking({})).not.toThrow();
        expect(checking({ parent: 1 })).toThrow('allowPermanent: true');
        expect(checking({ parent: 1, allowPermanent: true })).not.toThrow();
    });
});

describe('who may do what', () => {
    const identities = {
        identities: { admin: {}, shopper: { token: { id: 'static' } } },
        options: { defaultApiIdentity: 'admin' },
    } as unknown as ITestIdentities<'admin' | 'shopper'>;
    const allowing = (permissions: unknown): TestData<'admin' | 'shopper'> =>
        new TestData(DEFINITION, { '/books': { permissions } }, identities);
    const clients = { api: 'admin', apiAs: (name: string) => name };

    test('comes from permissions', () => {
        const data = allowing({ get: ['admin', 'shopper:own'], list: ['shopper:own'], delete: [] });
        expect(data.allowed('/books', 'get').map(({ name }) => name)).toEqual(['shopper']);
        expect(data.refused('/books', 'delete').map(({ name }) => name)).toEqual([
            'admin',
            'shopper',
        ]);
        expect(data.limited('/books').map(({ name }) => name)).toEqual(['shopper']);
    });

    test('decides who creates the record of a test', () => {
        const own = allowing({ get: ['shopper:own'] });
        const all = allowing({ get: ['shopper'] });
        const [owner] = own.allowed('/books', 'get');
        const [anybody] = all.allowed('/books', 'get');
        expect(owner && own.creatorFor('/books', owner, clients)).toBe('shopper');
        expect(anybody && all.creatorFor('/books', anybody, clients)).toBe('admin');
    });

    test('skips the test of a record that somebody may not create', () => {
        const data = allowing({ get: ['shopper:own'], post: ['admin'] });
        const [shopper] = data.allowed('/books', 'get');
        expect(() => shopper && data.creatorFor('/books', shopper, clients)).toThrow(
            'shopper may not create anything in /books',
        );
    });
});

describe('a list', () => {
    test('gives the identifiers of its items as text', () => {
        const data = dataWith({});
        data.record('/books', '/books/{bookId}', { body: async () => Promise.resolve({}) });
        expect(data.listed('/books', [{ bookId: 5 }, { id: '6' }])).toEqual(['5', '6']);
        expect(data.listed('/books', [])).toEqual([]);
        expect(() => {
            data.skipUnlessListed('/books', [{ id: 5 }], '5');
        }).not.toThrow();
        expect(() => {
            data.skipUnlessListed('/books', [{ id: 5 }], 7);
        }).toThrow('It may be on another page');
    });

    test('has to be one, with an identifier for each item', () => {
        const data = dataWith({});
        data.record('/books', '/books/{bookId}', { body: async () => Promise.resolve({}) });
        expect(() => data.listed('/books', { error: 'none' })).toThrow(
            'GET /books should answer with a list, as its schema says',
        );
        expect(() => data.listed('/books', [{ id: 5 }, {}])).toThrow(
            'Item 2 in the answer to GET /books has no identifier',
        );
    });

    test('may be inside another object', () => {
        const wrapped = new TestData(
            {
                ...DEFINITION,
                endpoints: { '/books': { methods: {}, list: { key: 'data', query: [] } } },
            },
            {},
        );
        wrapped.record('/books', '/books/{bookId}', { body: async () => Promise.resolve({}) });
        expect(wrapped.listed('/books', { data: [{ id: 1 }] })).toEqual(['1']);
        expect(() => wrapped.listed('/books', [{ id: 1 }])).toThrow('a list in `data`');
    });
});
