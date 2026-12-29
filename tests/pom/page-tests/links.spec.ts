// The generated test of links and images, against a small site of its own: what it asks for, what it
// leaves alone, and what it says about something that does not work.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { stripVTControlCharacters } from 'node:util';
import { defineConfig } from '../../../src/define-config.ts';
import {
    definePage,
    expect,
    LinkTests,
    test,
    type IAnyPageSettings,
    type ILink,
    type IPageTestFixtures,
} from '../../../src/pom/index.ts';

/** What the site shows at each path. Other paths answer `404`, or what the test says. */
type TSite = Partial<Record<string, string | ((response: ServerResponse) => void)>>;

/** A site, and what it was asked for. */
interface ISite {
    /** Its address. */
    readonly origin: string;
    /** The requests that no browser sent, as `GET /path`. */
    readonly asked: readonly string[];
    /** Their headers. */
    readonly headers: readonly IncomingMessage['headers'][];
}

const PIXEL =
    '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><path d="M0 0h9v9z"/></svg>';

const image = (response: ServerResponse): void => {
    response.writeHead(200, { 'content-type': 'image/svg+xml' }).end(PIXEL);
};

const answer =
    (status: number, headers: Record<string, string> = {}) =>
    (response: ServerResponse): void => {
        response.writeHead(status, headers).end();
    };

/** Runs a site for the length of a step. */
async function withSite(
    pages: TSite,
    step: (site: ISite) => Promise<void>,
    fallback: (response: ServerResponse) => void = answer(404),
): Promise<void> {
    const asked: string[] = [];
    const headers: IncomingMessage['headers'][] = [];
    const contents = new Map(Object.entries(pages));
    const server = createServer((request, response) => {
        const path = request.url ?? '/';
        // Browsers say what a request is for, and the requests of the test do not.
        const isBrowser = request.headers['sec-fetch-dest'] !== undefined;
        if (!isBrowser && !path.includes('no-such-page')) {
            asked.push(`${request.method ?? ''} ${path}`);
            headers.push(request.headers);
        }
        const content = contents.get(path);
        if (typeof content === 'string') {
            response.writeHead(200, { 'content-type': 'text/html' });
            response.end(`<!doctype html><title>Shop</title><h1>Shop</h1>${content}`);
        } else if (typeof content === 'function') {
            content(response);
        } else {
            fallback(response);
        }
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    try {
        await step({ origin: `http://127.0.0.1:${String(port)}`, asked, headers });
    } finally {
        server.closeAllConnections();
        server.close();
    }
}

/** A page object for an address. */
function pageAt(path: string) {
    return class extends definePage({
        path,
        sections: { header: { title: (root) => root.getByRole('heading') } },
    }) {};
}

/** Collects the links of pages that one visitor opens, and gives the test that did it. */
async function collect(
    fixtures: IPageTestFixtures,
    pages: Record<string, unknown>,
    data: Record<string, IAnyPageSettings> = {},
    ignore: readonly string[] = [],
): Promise<{ readonly links: LinkTests; readonly found: readonly ILink[] }> {
    const [links] = LinkTests.all(pages, data, { ignore });
    if (links === undefined) {
        throw new Error('There is no test.');
    }
    return { links, found: await links.collect(fixtures) };
}

/** Why a step failed. */
async function problemOf(step: Promise<unknown>): Promise<string> {
    const error: unknown = await step.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    return error instanceof Error ? stripVTControlCharacters(error.message) : '';
}

/** The notes in the report of the running test. */
function notes(): readonly string[] {
    return test
        .info()
        .annotations.filter(({ type }) => type === 'links')
        .map(({ description = '' }) => description);
}

test('links and images that work pass, and each address is asked for once', async ({ web }) => {
    const menu = `<nav><a href="/">Home</a> <a href="/about#team">About</a> <a href="/about">Us</a></nav>`;
    const site = { '/': `${menu}<img src="/cup.svg" loading="eager">`, '/about': menu };

    await withSite({ ...site, '/cup.svg': image }, async ({ origin, asked }) => {
        const pages = { HomePage: pageAt(`${origin}/`), AboutPage: pageAt(`${origin}/about`) };
        const { links, found } = await collect({ web }, pages);
        await links.expectToWork(found);

        expect(found.map(({ address }) => address.replace(origin, ''))).toEqual(['/about', '/']);
        expect(asked.toSorted()).toEqual(['HEAD /', 'HEAD /about']);
    });
});

test('a generated link test leaves out paths from the current config', async ({ web }) => {
    defineConfig({ ui: { links: { ignore: ['/old/*'] } } });
    try {
        await withSite(
            { '/': '<a href="/old/help">Help</a><a href="/about">About</a>' },
            async ({ origin }) => {
                const [links] = LinkTests.all({ ShopPage: pageAt(origin) }, {});
                expect(links).toBeDefined();
                const found = await links?.collect({ web });
                expect(found).toEqual([expect.objectContaining({ address: `${origin}/about` })]);
            },
        );
    } finally {
        defineConfig({});
    }
});

test('what does not work is named, with the page and the text', async ({ web }) => {
    const content = `
        <a href="/gone">Old   offers</a> <a href="/broken?id=7&token=abcdefghijklmnop">Report</a>
        <a href="/moved">Moved</a> <img src="/missing.png" alt="A cup"> <a href="/closed">Admin</a>
        <a href="/post-only">Pay</a>`;
    const site: TSite = {
        '/': content,
        '/again': '<a href="/gone">Offers</a>',
        '/broken?id=7&token=abcdefghijklmnop': answer(503),
        '/moved': answer(302, { location: '/nowhere' }),
        '/closed': answer(403),
        '/post-only': answer(405),
    };

    await withSite(site, async ({ origin }) => {
        const pages = { HomePage: pageAt(`${origin}/`), AgainPage: pageAt(`${origin}/again`) };
        const { links, found } = await collect({ web }, pages);
        const problem = await problemOf(links.expectToWork(found));

        expect(problem).toContain('Every link and image should lead somewhere.');
        expect([...problem.matchAll(/^\+ {3}"(.+)",$/gmu)].map(([, text]) => text)).toEqual([
            'HomePage (and 1 more) links to /gone (Old offers), which answers 404',
            'HomePage links to /broken?id=7&token=… (Report), which answers 503',
            'HomePage links to /moved (Moved), which answers 404',
            'HomePage shows /missing.png (A cup), which answers 404',
        ]);
    });
});

test('what a plain visit does not read is left alone', async ({ web }) => {
    const content = `
        <a href="https://elsewhere.test/">Elsewhere</a> <a href="#top">Top</a> <a href="">Here</a>
        <a href="mailto:a@b.test">Mail</a> <a href="javascript:void 0">Menu</a> <a>No address</a>
        <a href="/sign-out" data-method="delete">Sign out</a>
        <a href="/items/1" data-turbo-method="DELETE">Delete</a>
        <a href="http://[">Wrong</a> <img src="data:image/png;base64,AAAA"> <img alt="None">
        <a href="/old/offers?page=2">Ignored</a> <a href="/exact">Ignored</a>
        <a href="/sign-out/now">Ignored</a> <a href="/&uuml;ber-uns">Ignored</a>
        <a href="/exactly" data-method="get">Kept</a>`;

    await withSite({ '/': content }, async ({ origin }) => {
        const { found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) }, {}, [
            '/old/*',
            '/exact',
            '/sign-out/*',
            '/über-uns',
        ]);

        expect(found).toEqual([
            { kind: 'link', address: `${origin}/exactly`, label: 'Kept', pages: ['HomePage'] },
        ]);
    });
});

test('nobody is signed in when an address is asked for', async ({ web }) => {
    const site = {
        '/': '<a href="/set">Set</a> <a href="/one">One</a> <a href="/two">Two</a>',
        '/set': answer(200, { 'set-cookie': 'session=from-link; Path=/' }),
        '/one': answer(200),
        '/two': answer(200),
    };

    await withSite(site, async ({ origin, headers }) => {
        await web.page.context().addCookies([{ name: 'session', value: 'secret', url: origin }]);
        const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });
        await links.expectToWork(found);

        expect(headers).toHaveLength(3);
        expect(headers.filter(({ cookie }) => cookie !== undefined)).toEqual([]);
    });
});

test.describe('with a sign-in in the config', () => {
    const secret = 'Basic c2FtOnNlY3JldA==';
    test.use({ httpCredentials: { username: 'sam', password: 'secret', send: 'always' } });

    test('its credentials are not sent either', async ({ web, request }) => {
        await withSite({ '/': '<a href="/one">One</a>', '/one': answer(200) }, async (site) => {
            const { links, found } = await collect(
                { web },
                { HomePage: pageAt(`${site.origin}/`) },
            );
            await links.expectToWork(found);
            await request.get(`${site.origin}/one`);

            // The last one shows that the config's credentials do work.
            expect(site.headers.map(({ authorization }) => authorization)).toEqual([
                undefined,
                secret,
            ]);
        });
    });
});

test('a server that only knows GET is asked once more', async ({ web }) => {
    await withSite({ '/': '<a href="/guide">Guide</a>' }, async ({ origin, asked }) => {
        const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });

        await expect(links.expectToWork(found)).rejects.toThrow('/guide');
        expect(asked).toEqual(['HEAD /guide', 'GET /guide']);
    });
});

test.describe('a site that answers every address with the same page', () => {
    const everything = (response: ServerResponse): void => {
        response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>App</h1>');
    };

    test('only its images are checked, and the report says so', async ({ web }) => {
        const content = '<a href="/gone">Gone</a> <img src="/missing.png">';

        await withSite(
            { '/': content },
            async ({ origin, asked }) => {
                const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });

                await expect(links.expectToWork(found)).rejects.toThrow(
                    'HomePage shows /missing.png, which answers a page and not an image',
                );
                expect(asked).toEqual(['HEAD /missing.png']);
                expect(notes()).toEqual([
                    expect.stringContaining('so links there cannot be checked'),
                ]);
            },
            everything,
        );
    });

    test('without images, the test is skipped', async ({ web }) => {
        await withSite(
            { '/': '<a href="/gone">Gone</a>' },
            async ({ origin }) => {
                const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });

                await expect(links.expectToWork(found)).rejects.toThrow('cannot be checked');
                // Skipping marked this test as skipped too.
                test.info().expectedStatus = 'passed';
            },
            everything,
        );
    });
});

test('pages without links have nothing to check, and the report says so', async ({ web }) => {
    await withSite({ '/': '' }, async ({ origin }) => {
        const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });

        await expect(links.expectToWork(found)).rejects.toThrow('no links or images');
        // Skipping marked this test as skipped too.
        test.info().expectedStatus = 'passed';
    });
});

test('a page that does not open is noted, and the others are checked', async ({ web }) => {
    await withSite({ '/': '<a href="/guide">Guide</a>' }, async ({ origin }) => {
        const pages = { GonePage: pageAt(`${origin}/gone`), HomePage: pageAt(`${origin}/`) };
        const { found } = await collect({ web }, pages);

        expect(found.map(({ pages: names }) => names)).toEqual([['HomePage']]);
        expect(notes()).toEqual([
            'GonePage did not open, so its links and images were not checked.',
        ]);
    });
});

test('when no page opens, the test fails with the reason', async ({ web }) => {
    await withSite({}, async ({ origin }) => {
        const pages = { GonePage: pageAt(`${origin}/gone`) };

        await expect(collect({ web }, pages)).rejects.toThrow('GonePage answered 404');
    });
});

test('at most 200 addresses are asked for, and the report says how many are left', async ({
    web,
}) => {
    const items = Array.from({ length: 230 }, (_item, index) => `/item/${String(index)}`);
    const site: TSite = {
        '/': items.map((path) => `<a href="${path}">Item</a>`).join(' '),
        ...Object.fromEntries(items.map((path) => [path, answer(200)])),
    };

    await withSite(site, async ({ origin, asked }) => {
        const { links, found } = await collect({ web }, { HomePage: pageAt(`${origin}/`) });
        await links.expectToWork(found);

        expect(asked).toHaveLength(200);
        expect(notes()).toEqual(['Checked the first 200 addresses. 30 more were left out.']);
    });
});

test('there is a test for each visitor, and none for a page that is turned off', () => {
    const pages = {
        HomePage: pageAt('/'),
        ParcelsPage: pageAt('/parcels'),
        RoutePage: pageAt('/route'),
        HiddenPage: pageAt('/hidden'),
        notAPage: 'text',
    };
    const courier = { ui: 'courier' };
    const tests = LinkTests.all(pages, {
        ParcelsPage: { identity: courier },
        RoutePage: { identity: courier },
        HiddenPage: { links: false, identity: { ui: 'admin' } },
    });

    expect(tests.map(({ title }) => title)).toEqual([
        'Links and images work',
        'Links and images work for courier',
    ]);
    expect(tests.map((links) => links.use())).toEqual([{}, { identity: courier }]);
    expect(tests[0]?.tags()).toEqual(['@ui', '@no-changes', '@generated']);
    expect(LinkTests.all({ HomePage: pages.HomePage }, { HomePage: { links: false } })).toEqual([]);
});

test('each test has a title of its own, also when two visitors have the same name', () => {
    const pages = {
        HomePage: pageAt('/'),
        ParcelsPage: pageAt('/parcels'),
        AreaPage: pageAt('/area'),
    };
    const tests = LinkTests.all(pages, {
        ParcelsPage: { identity: { ui: 'courier' } },
        AreaPage: { identity: { delivery: 'courier' } },
    });

    expect(tests.map(({ title }) => title)).toEqual([
        'Links and images work',
        'Links and images work for courier (ui)',
        'Links and images work for courier (delivery)',
    ]);
});
