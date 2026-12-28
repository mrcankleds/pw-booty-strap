// Runs the generated tests of the library API against a server that does what its schema says, and
// then against the same server with one fault at a time, which the right tests have to notice.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test as base } from '@playwright/test';
import * as z from 'zod';
import { TAGS, type TTag } from '../../src/tags.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

/** What can be wrong with the server. */
type TFault =
    | 'accepts any length'
    | 'accepts missing fields'
    | 'answers authors with an error as a success'
    | 'answers authors with notes without an id'
    | 'changes books before it refuses'
    | 'cuts long titles'
    | 'deletes nothing'
    | 'does not know the author'
    | 'finds no titles'
    | 'ignores PUT'
    | 'ignores the title'
    | 'lets anybody delete books'
    | 'lists every note'
    | 'needs no sign-in'
    | 'PATCH resets the rest'
    | 'reads the wrong book'
    | 'reads the wrong title'
    | 'refuses authors'
    | 'refuses the last page'
    | 'refuses the longest title'
    | 'shows every note';

/** An answer: a status, a body and a `Location`. */
interface IReply {
    readonly status: number;
    readonly body?: unknown;
    readonly location?: string;
}

/** The tests of a file or a `describe` in Playwright's JSON report. */
const SPECS = z.object({
    specs: z
        .array(
            z.object({
                title: z.string(),
                tests: z.array(
                    z.object({
                        status: z.enum(['expected', 'unexpected', 'skipped', 'flaky']),
                        annotations: z.array(z.object({ description: z.string().optional() })),
                    }),
                ),
            }),
        )
        .default([]),
});
/** A file, with the `describe` blocks in it. */
const SUITE = SPECS.extend({ suites: z.array(SPECS).default([]) });
const REPORT = z.object({ suites: z.array(SUITE), errors: z.array(z.unknown()) });

const BOOK = z.strictObject({
    title: z.string().min(2).max(40),
    pages: z.int().min(1).max(5000),
    format: z.enum(['paper', 'digital']),
    shelf: z
        .string()
        .regex(/^[A-Z]\d$/)
        .optional(),
});
const REVIEW = z.object({ text: z.string() });
const LETTER = z.object({ to: z.email() });
const HOUR = z.int().min(0).max(23);
const HOURS = z.object({ opens: HOUR, closes: HOUR });

type TBook = z.infer<typeof BOOK>;

/** The people who can sign in. Their tokens are their names. */
const PEOPLE = ['librarian', 'author', 'reader'] as const;
type TPerson = (typeof PEOPLE)[number];

/** A request, once it is read. */
interface ICall {
    readonly method: string;
    readonly path: string;
    readonly query: URLSearchParams;
    readonly body: unknown;
    /** Whose token it has. */
    readonly person: TPerson | undefined;
}

/** The library, as its schema describes it. */
class Library {
    public readonly books = new Map<number, TBook>();
    public readonly reviews = new Map<string, string>();
    public readonly notes = new Map<number, string>();
    /** Who created each book and note. */
    readonly #owners = new Map<number, TPerson>();
    public hours: unknown = { opens: 9, closes: 17 };
    public fault: TFault | undefined;
    /** How long, in milliseconds, it takes to answer. */
    public delay = 0;
    public url = '';
    /** Who was sent a letter, which nobody can take back. */
    public readonly letters: string[] = [];
    /** Whether the config of the tests says that nobody needs the data afterwards. */
    public isThrownAway = false;
    /** The methods of the requests that it received. */
    public readonly methods = new Set<string>();
    readonly #server: Server;
    #last = 0;

    private constructor(public readonly folder: string) {
        this.#server = createServer((request, response) => {
            void this.#read(request).then(async ({ status, body, location }) => {
                await sleep(this.delay);
                response.writeHead(status, {
                    'content-type': 'application/json',
                    ...(location === undefined ? {} : { location }),
                });
                response.end(body === undefined ? undefined : JSON.stringify(body));
            });
        });
    }

    public static async open(): Promise<Library> {
        const library = new Library(await mkdtemp(join(tmpdir(), 'pb-library-')));
        library.#server.listen(0, '127.0.0.1');
        await once(library.#server, 'listening');
        const address = library.#server.address();
        library.url = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
        return library;
    }

    public async close(): Promise<void> {
        this.#server.closeAllConnections();
        this.#server.close();
        await once(this.#server, 'close');
        await removeFolder(this.folder);
    }

    /**
     * Runs the generated tests, all of them or those with a tag, in one or more projects at once, and
     * gives the titles of those that failed and were skipped.
     */
    public async runTests(
        tag?: TTag,
        projects = 1,
    ): Promise<{ failed: string[]; passed: string[]; skipped: string[] }> {
        // Playwright's own variables would make the second process think that it is a worker.
        const inherited = Object.entries(process.env).filter(
            ([name]) => !/^(?:TEST_|PLAYWRIGHT_|PW_)/u.test(name),
        );
        const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
        const config = join(import.meta.dirname, 'generated-tests.config.ts');
        const chosen = tag === undefined ? [] : ['--grep', tag];
        const run = spawn(process.execPath, [cli, 'test', '-c', config, ...chosen], {
            cwd: this.folder,
            env: {
                ...Object.fromEntries(inherited),
                LIBRARY_URL: this.url,
                LIBRARY_PROJECTS: String(projects),
                LIBRARY_IS_THROWN_AWAY: String(this.isThrownAway),
                LIBRARY_OUTPUT: join(this.folder, 'results'),
            },
        });
        let output = '';
        run.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
        run.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
        await once(run, 'close');
        const { suites, errors } = REPORT.parse(JSON.parse(output.slice(output.indexOf('{'))));
        expect(errors).toEqual([]);
        const tests = suites
            .flatMap((file) => [file, ...file.suites])
            .flatMap(({ specs }) => specs)
            .flatMap(({ title, tests: runs }) => runs.map((result) => ({ title, ...result })));
        const titled = (status: string): string[] =>
            tests.filter((result) => result.status === status).map(({ title }) => title);
        return {
            failed: titled('unexpected'),
            passed: titled('expected'),
            skipped: tests
                .filter(({ status }) => status === 'skipped')
                .map(({ title, annotations }) => `${title}: ${annotations[0]?.description ?? ''}`),
        };
    }

    async #read(request: IncomingMessage): Promise<IReply> {
        const chunks: Buffer[] = [];
        for await (const chunk of request) {
            chunks.push(chunk as Buffer);
        }
        const text = Buffer.concat(chunks).toString();
        this.methods.add(request.method ?? '');
        const token = request.headers.authorization?.replace('Bearer ', '');
        const { pathname, searchParams } = new URL(request.url ?? '/', this.url);
        return this.#answer({
            method: request.method ?? '',
            path: pathname,
            query: searchParams,
            body: text === '' ? undefined : JSON.parse(text),
            person: this.#personWith(token),
        });
    }

    #personWith(token: string | undefined): TPerson | undefined {
        const person = PEOPLE.find((name) => name === token);
        if (person === 'author' && this.fault === 'does not know the author') {
            return undefined;
        }
        return person ?? (this.fault === 'needs no sign-in' ? 'librarian' : undefined);
    }

    #answer(call: ICall): IReply {
        const { method, path, body } = call;
        const [, collection, id, reviews, reviewId = ''] = path.split('/');
        if (collection === 'hours') {
            return this.#hours(call);
        }
        if (collection === 'notes') {
            return this.#notes(call, id);
        }
        if (collection === 'letters') {
            return this.#sendLetter(body);
        }
        if (collection !== 'books') {
            return { status: 404 };
        }
        if (id !== undefined && reviews !== undefined) {
            return this.#review(method, `${id}/${reviewId}`, body);
        }
        return id === undefined ? this.#books(call) : this.#oneBook(call, Number(id));
    }

    #sendLetter(body: unknown): IReply {
        const letter = LETTER.safeParse(body);
        if (!letter.success) {
            return { status: 400 };
        }
        this.letters.push(letter.data.to);
        return { status: 202 };
    }

    #books({ method, body, person, query }: ICall): IReply {
        if (method === 'GET') {
            const found = [...this.books].filter(([, book]) => this.#isFound(book, query));
            return { status: 200, body: found.map(([id]) => this.#shown(id)) };
        }
        if (person === undefined) {
            return { status: 401 };
        }
        return this.#mayCreate(person) ? this.#addBook(person, body) : { status: 403 };
    }

    /** Searches in titles, whatever their capitals, and compares a format exactly. */
    #isFound({ title, format }: TBook, query: URLSearchParams): boolean {
        const wanted = this.fault === 'ignores the title' ? null : query.get('title');
        const hasTitle =
            wanted === null ||
            (this.fault !== 'finds no titles' &&
                title.toLowerCase().includes(wanted.toLowerCase()));
        return hasTitle && (query.get('format') ?? format) === format;
    }

    /** Answers a request for one book, if the person may make it. */
    #oneBook({ method, body, person }: ICall, id: number): IReply {
        if (method !== 'GET' && person === undefined) {
            return { status: 401 };
        }
        const isAllowed =
            method === 'GET' || !this.books.has(id) || this.#mayChange(method, person, id);
        const reply =
            isAllowed || this.fault === 'changes books before it refuses'
                ? this.#book(method, id, body)
                : undefined;
        return isAllowed && reply !== undefined ? reply : { status: 403 };
    }

    #mayChange(method: string, person: TPerson | undefined, id: number): boolean {
        const isOpen = this.fault === 'lets anybody delete books' && method === 'DELETE';
        return isOpen || this.#owns(person, id);
    }

    #mayCreate(person: TPerson): boolean {
        return person === 'librarian' || (person === 'author' && this.fault !== 'refuses authors');
    }

    #owns(person: TPerson | undefined, id: number): boolean {
        return person === 'librarian' || this.#owners.get(id) === person;
    }

    #notes({ method, body, person }: ICall, id: string | undefined): IReply {
        if (person === undefined) {
            return { status: 401 };
        }
        if (id !== undefined) {
            return this.#note(method, person, Number(id));
        }
        return method === 'POST' ? this.#addNote(person, body) : this.#listNotes(person);
    }

    #addNote(person: TPerson, body: unknown): IReply {
        const note = REVIEW.safeParse(body);
        if (!this.#mayCreate(person)) {
            return { status: 403 };
        }
        if (!note.success) {
            return { status: 400 };
        }
        this.#last += 1;
        this.notes.set(this.#last, note.data.text);
        this.#owners.set(this.#last, person);
        return { status: 201, body: { id: this.#last, text: note.data.text } };
    }

    #listNotes(person: TPerson): IReply {
        const items = [...this.notes]
            .filter(([id]) => this.#owns(person, id) || this.fault === 'lists every note')
            .map(([id, text]) => ({ id, text }));
        if (person === 'author' && this.fault === 'answers authors with an error as a success') {
            return { status: 200, body: { error: 'none' } };
        }
        if (person === 'author' && this.fault === 'answers authors with notes without an id') {
            return { status: 200, body: { items: [{ text: 'Lost' }] } };
        }
        return person === 'reader' ? { status: 403 } : { status: 200, body: { items } };
    }

    #note(method: string, person: TPerson, id: number): IReply {
        const isShown = this.fault === 'shows every note' && method === 'GET';
        const text = this.#owns(person, id) || isShown ? this.notes.get(id) : undefined;
        if (text === undefined) {
            // Does not tell whether the note exists.
            return { status: 404 };
        }
        if (method === 'DELETE') {
            this.notes.delete(id);
            return { status: 204 };
        }
        return { status: 200, body: { id, text } };
    }

    #hours({ method, body, person }: ICall): IReply {
        if (method === 'PUT') {
            if (person !== 'librarian') {
                return { status: person === undefined ? 401 : 403 };
            }
            if (!HOURS.safeParse(body).success) {
                return { status: 400 };
            }
            this.hours = body;
        }
        return { status: 200, body: this.hours };
    }

    #addBook(person: TPerson, body: unknown): IReply {
        const book = this.#checked(body);
        if (book === undefined) {
            return { status: 422 };
        }
        this.#last += 1;
        this.books.set(this.#last, book);
        this.#owners.set(this.#last, person);
        return { status: 201, body: this.#shown(this.#last) };
    }

    #book(method: string, id: number, body: unknown): IReply {
        const current = this.books.get(id);
        if (current === undefined) {
            return { status: 404 };
        }
        if (method === 'GET') {
            const wrongId = this.fault === 'reads the wrong book' ? { id: id + 1 } : {};
            const wrongTitle = this.fault === 'reads the wrong title' ? { title: 'Lost' } : {};
            return { status: 200, body: { ...this.#shown(id), ...wrongId, ...wrongTitle } };
        }
        return method === 'DELETE' ? this.#remove(id) : this.#change(method, id, current, body);
    }

    #remove(id: number): IReply {
        if (this.fault !== 'deletes nothing') {
            this.books.delete(id);
        }
        return { status: 204 };
    }

    #change(method: string, id: number, current: TBook, body: unknown): IReply {
        const blank = { title: 'Untitled', pages: 1, format: 'paper' };
        const kept = this.fault === 'PATCH resets the rest' ? blank : current;
        const changes = z.record(z.string(), z.unknown()).parse(body);
        const book = this.#checked(method === 'PATCH' ? { ...kept, ...changes } : body);
        if (book === undefined) {
            return { status: 422 };
        }
        if (method === 'PATCH' || this.fault !== 'ignores PUT') {
            this.books.set(id, book);
        }
        // Echoes a PUT that it ignored, as if it had worked.
        return { status: 200, body: { ...this.#shown(id), ...book } };
    }

    #review(method: string, key: string, body: unknown): IReply {
        if (method === 'POST') {
            const review = REVIEW.safeParse(body);
            this.#last += 1;
            const location = `/books/${key}r${String(this.#last)}`.replace(
                /\/(?=r\d+$)/u,
                '/reviews/',
            );
            if (!review.success) {
                return { status: 400 };
            }
            this.reviews.set(`${key}r${String(this.#last)}`, review.data.text);
            return { status: 201, location };
        }
        if (key.endsWith('/')) {
            return { status: 200, body: [] };
        }
        const text = this.reviews.get(key);
        if (text === undefined) {
            return { status: 404 };
        }
        if (method === 'DELETE') {
            this.reviews.delete(key);
            return { status: 204 };
        }
        return { status: 200, body: { reviewId: key.split('/')[1], text } };
    }

    #shown(id: number): object {
        return { ...this.books.get(id), id, updatedAt: new Date().toISOString() };
    }

    #checked(body: unknown): TBook | undefined {
        const fields = z.record(z.string(), z.unknown()).parse(body);
        const filled =
            this.fault === 'accepts missing fields'
                ? { title: 'Untitled', pages: 1, format: 'paper', ...fields }
                : fields;
        return this.#kept(BOOK.safeParse({ ...filled, title: this.#cut(filled['title']) }).data);
    }

    /** Makes a title fit instead of refusing it. */
    #cut(title: unknown): unknown {
        if (typeof title !== 'string') {
            return title;
        }
        if (this.fault === 'cuts long titles') {
            return title.length > 40 ? title : title.slice(0, 30);
        }
        return this.fault === 'accepts any length' ? title.padEnd(2).slice(0, 40) : title;
    }

    /** Refuses a book at a limit, as `<` does where `<=` belongs. */
    #kept(book: TBook | undefined): TBook | undefined {
        const isRefused =
            (this.fault === 'refuses the longest title' && book?.title.length === 40) ||
            (this.fault === 'refuses the last page' && book?.pages === 5000);
        return isRefused ? undefined : book;
    }
}

const test = base.extend<{ library: Library }>({
    library: async ({}, use) => {
        const library = await Library.open();
        await use(library);
        await library.close();
    },
});
test.describe.configure({ mode: 'parallel', timeout: 60_000 });

test('pass on an API that does what its schema says, and leave nothing behind', async ({
    library,
}) => {
    const { failed, passed, skipped } = await library.runTests();

    expect(failed).toEqual([]);
    expect(passed.length).toBeGreaterThan(50);
    // The CRUD tests run as the default API identity already.
    expect(passed.filter((title) => title.includes(' as librarian'))).toEqual([]);
    expect(passed).toContain("DELETE /books/{bookId} as author (somebody else's) is refused");
    expect(passed).toContain('GET /books filtered by title lists only matches');
    expect([library.books, library.reviews, library.notes].map(({ size }) => size)).toEqual([
        0, 0, 0,
    ]);
    expect(library.hours).toEqual({ opens: 9, closes: 17 });
    expect(await readdir(join(library.folder, 'playwright/.clean-up/records'))).toEqual([]);

    const reasonFor = (title: string): string =>
        skipped.find((line) => line.startsWith(`${title}: `))?.slice(title.length + 2) ?? '';
    expect(reasonFor('POST /books with format as an object is refused')).toBe('Known bug 123');
    // A correct API cannot be blamed for a value that another record has already.
    expect(skipped.filter((line) => line.includes('409'))).toEqual([]);
    expect(reasonFor('POST /letters is accepted')).toContain(
        "`'/letters': { allowPermanent: true }`",
    );
    expect(library.letters).toEqual([]);
    expect(reasonFor('POST /loans creates a loan')).toContain("`'/loans': { post: { card: … } }`");
    expect(reasonFor('GET /members/{id} reads a member')).toContain("`'/members': { item: … }`");
});

test('also make changes that clean-up cannot undo when the config allows them', async ({
    library,
}) => {
    library.isThrownAway = true;
    const { failed, passed } = await library.runTests(TAGS.crud.create);

    expect(failed).toEqual([]);
    expect(passed).toContain('POST /letters is accepted');
    expect(library.letters).not.toHaveLength(0);
});

test('change nothing when only those tagged @no-changes run', async ({ library }) => {
    const { failed, passed } = await library.runTests(TAGS.run.noChanges);

    expect(failed).toEqual([]);
    expect(passed).toContain('GET /books lists books');
    expect(passed).toContain('GET /hours is answered');
    expect([...library.methods]).toEqual(['GET']);
});

test('take turns with the one value of an endpoint when several projects run at once', async ({
    library,
}) => {
    // Long enough for the tests of one project to fall between those of another.
    library.delay = 20;
    const { failed, passed } = await library.runTests('@opening-hours', 3);

    expect(failed).toEqual([]);
    expect(passed.filter((title) => title === 'PUT /hours replaces it')).toHaveLength(3);
    expect(library.hours).toEqual({ opens: 9, closes: 17 });
    expect(await readdir(join(library.folder, 'playwright/.clean-up/records'))).toEqual([]);
});

test('run by a tag that test-data.ts gives an endpoint', async ({ library }) => {
    const { failed, passed } = await library.runTests('@opening-hours');

    expect(failed).toEqual([]);
    expect(passed).not.toHaveLength(0);
    expect(passed.filter((title) => !title.includes(' /hours '))).toEqual([]);
});

/** Titles of the tests that change a book as somebody. */
const booksAs = (who: string, methods = ['PUT', 'PATCH', 'DELETE']): readonly string[] =>
    methods.map((method) => `${method} /books/{bookId} as ${who}`);

/** Titles of the tests that send a value at a limit, with each method. */
const atLimit = (limit: string): readonly string[] =>
    ['POST /books', 'PUT /books/{bookId}', 'PATCH /books/{bookId}'].map(
        (route) => `${route} with the ${limit} is accepted`,
    );

const FAULTS: Readonly<Record<TFault, readonly string[]>> = {
    'accepts any length': [
        'POST /books with title too short is refused',
        'POST /books with title too long is refused',
        'PUT /books/{bookId} with title too short is refused',
        'PUT /books/{bookId} with title too long is refused',
        'PATCH /books/{bookId} with title too short is refused',
        'PATCH /books/{bookId} with title too long is refused',
    ],
    'accepts missing fields': ['title', 'pages', 'format'].flatMap((field) => [
        `POST /books without ${field} is refused`,
        `PUT /books/{bookId} without ${field} is refused`,
    ]),
    'answers authors with an error as a success': [
        "GET /notes as author leaves out somebody else's",
    ],
    'answers authors with notes without an id': ["GET /notes as author leaves out somebody else's"],
    'cuts long titles': atLimit('longest title'),
    // The author's own books are changed as they should be.
    'changes books before it refuses': [
        ...booksAs('reader is refused'),
        ...booksAs("author (somebody else's) is refused"),
    ],
    'deletes nothing': ['DELETE /books/{bookId} deletes a book'],
    'does not know the author': [
        'POST /books as author is allowed',
        ...booksAs('author (their own) is allowed'),
        ...booksAs("author (somebody else's) is refused"),
        'PUT /hours as author is refused',
        'GET /notes as author is allowed',
        "GET /notes as author leaves out somebody else's",
        'POST /notes as author is allowed',
        'GET /notes/{id} as author (their own) is allowed',
        "GET /notes/{id} as author (somebody else's) is refused",
    ],
    'finds no titles': ['GET /books filtered by title lists only matches'],
    // Neither the test before nor those after it notice, because each stands on its own.
    'ignores PUT': [
        'PUT /books/{bookId} replaces a book',
        ...['shortest title', 'longest title', 'smallest pages', 'largest pages'].map(
            (limit) => `PUT /books/{bookId} with the ${limit} is accepted`,
        ),
    ],
    'ignores the title': ['GET /books filtered by title lists only matches'],
    'lets anybody delete books': [
        ...booksAs('reader is refused', ['DELETE']),
        ...booksAs("author (somebody else's) is refused", ['DELETE']),
    ],
    'lists every note': ["GET /notes as author leaves out somebody else's"],
    'needs no sign-in': [
        'POST /books',
        'PUT /books/{bookId}',
        'PATCH /books/{bookId}',
        'DELETE /books/{bookId}',
        'GET /notes',
        'POST /notes',
        'GET /notes/{id}',
        'PUT /hours',
        'DELETE /notes/{id}',
    ].flatMap((route) => [
        `${route} without a sign-in is refused`,
        // `permissions` says nothing about who may delete a note.
        ...(route === 'DELETE /notes/{id}' ? [] : [`${route} as passerby is refused`]),
    ]),
    'PATCH resets the rest': ['PATCH /books/{bookId} changes a book'],
    'reads the wrong book': ['GET /books/{bookId} reads a book'],
    // A PUT and a PATCH are checked by reading the book again, and no list has a book with that title.
    'reads the wrong title': [
        'GET /books/{bookId} reads a book',
        'GET /books filtered by title lists only matches',
        'PUT /books/{bookId} replaces a book',
        'PATCH /books/{bookId} changes a book',
        ...['shortest title', 'longest title'].flatMap((limit) => atLimit(limit).slice(1)),
    ],
    'refuses authors': [
        'POST /books as author is allowed',
        ...booksAs('author (their own) is allowed'),
        'POST /notes as author is allowed',
        'GET /notes/{id} as author (their own) is allowed',
    ],
    'refuses the last page': atLimit('largest pages'),
    'refuses the longest title': atLimit('longest title'),
    'shows every note': [
        'GET /notes/{id} as reader is refused',
        "GET /notes/{id} as author (somebody else's) is refused",
    ],
};

for (const [fault, titles] of Object.entries(FAULTS)) {
    test(`notice an API that ${fault}`, async ({ library }) => {
        library.fault = z.enum(Object.keys(FAULTS)).parse(fault) as TFault;

        const { failed } = await library.runTests();

        expect(failed.toSorted()).toEqual([...titles].toSorted());
    });
}
