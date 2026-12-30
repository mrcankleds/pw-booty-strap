// What `draft` finds on a page, in every browser. The page here is a hard one: repeated names,
// private details, and forms and fields of several kinds.

import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
    PAGE_LINKS_FILE,
    PAGE_LOOK_FILE,
    type IPageLook,
    type IPageLookProblem,
} from '../../../src/lib/page-draft.ts';
import { removeFolder } from '../../../src/lib/testing/remove-folder.ts';
import { expect, PageReader, test, type WebFixture } from '../../../src/pom/index.ts';

const SITE = 'https://site.test';

/** Serves one document at every address of the site. */
async function serve(page: Page, body: string, status = 200): Promise<void> {
    await page.route(`${SITE}/**`, async (route) => {
        const html = `<!doctype html><html lang="en"><title>Shop</title>${body}</html>`;
        await route.fulfill({ status, contentType: 'text/html', body: html });
    });
}

/** Looks at a page as the command does, and gives the text of the result. */
async function lookText(web: WebFixture, address: string, baseURL?: string): Promise<string> {
    const results = await mkdtemp(join(tmpdir(), 'pb-page-draft-'));
    try {
        await PageReader.look({ web }, { address, baseURL }, results);
        return await readFile(join(results, PAGE_LOOK_FILE), 'utf8');
    } finally {
        await removeFolder(results);
    }
}

/** Looks at a page as the command does. */
async function look(
    web: WebFixture,
    address: string,
    baseURL?: string,
): Promise<IPageLook & IPageLookProblem> {
    return JSON.parse(await lookText(web, address, baseURL)) as IPageLook & IPageLookProblem;
}

test('finds the pages of the same site that a page links to', async ({ page, web }) => {
    await serve(
        page,
        `<a href="/shop/basket#top">Your <b>basket</b></a><a href="?sort=price">Sort</a>
        <a href="https://other.test/">Partner</a><a href="mailto:sam@example.com">Write</a>
        <a href="/help">Help</a><a href="/end" data-method="delete">End</a><img src="/cat.png" alt="Cat">`,
    );
    const results = await mkdtemp(join(tmpdir(), 'pb-page-links-'));
    try {
        const request = { address: `${SITE}/shop/`, baseURL: `${SITE}/shop/` };
        await PageReader.links({ web }, request, results);

        expect(JSON.parse(await readFile(join(results, PAGE_LINKS_FILE), 'utf8'))).toEqual([
            { address: './basket', label: 'Your basket' },
            { address: './?sort=price', label: 'Sort' },
            { address: `${SITE}/help`, label: 'Help' },
        ]);
    } finally {
        await removeFolder(results);
    }
});

test('finds what can be named, and where', async ({ page, web }) => {
    await serve(
        page,
        `<header>
            <a href="/">Home</a>
            <button>Basket (0)</button>
            <button>&#xF015; Theme</button>
            <nav aria-label="Main"><ul><li><a href="/help">Help</a></li></ul></nav>
        </header>
        <main>
            <h1>Blue mug</h1>
            <form>
                <label>Email <input type="email" value="sam@example.com"></label>
                <label>Password <input type="password" value="hunter2"></label>
                <label>Quantity <input type="number" value="3"></label>
                <label>Delivery <select><option>Standard</option><option>Next day</option></select></label>
                <button>Buy</button>
            </form>
            <button hidden>Hidden</button>
        </main>
        <footer><a href="/help">Help</a><a href="/me">Sam's account</a></footer>`,
    );

    const { path, areas, leftOut } = await look(web, `${SITE}/mugs`);

    expect(path).toBe(`${SITE}/mugs`);
    const help = { role: 'link', name: 'Help' };
    expect(areas).toEqual([
        {
            role: 'banner',
            parts: [
                { role: 'link', name: 'Home' },
                { role: 'button', name: 'Basket', piece: 'start' },
                { role: 'button', name: 'Theme', piece: 'part' },
            ],
        },
        {
            role: 'navigation',
            name: 'Main',
            scoped: true,
            parts: [help],
        },
        { role: 'main', parts: [{ role: 'heading', level: 1 }] },
        {
            role: 'form',
            parts: [
                { role: 'textbox', name: 'Email' },
                { role: 'textbox', name: 'Password' },
                { role: 'spinbutton', name: 'Quantity' },
                { role: 'combobox', name: 'Delivery', items: ['Standard', 'Next day'] },
                { role: 'button', name: 'Buy' },
            ],
        },
        { role: 'contentinfo', scoped: true, parts: [help] },
    ]);
    expect(leftOut).toEqual({ changing: 1 });
});

test('keeps a mix of individually scoped and page-wide parts without guessing a container', async ({
    page,
    web,
}) => {
    await serve(
        page,
        '<button>Save</button><button>Print</button>' +
            '<main><button>Save</button><button>Open</button></main>',
    );

    const { areas, leftOut } = await look(web, `${SITE}/`);

    expect(areas).toEqual([
        {
            role: 'main',
            parts: [
                { role: 'button', name: 'Print' },
                { role: 'button', name: 'Save', within: { role: 'main' } },
                { role: 'button', name: 'Open' },
            ],
        },
    ]);
    expect(leftOut).toEqual({ ambiguous: 1 });
});

test('never writes down what is typed in a field, or a private name', async ({ page, web }) => {
    await serve(
        page,
        `<h1>Orders of Sam</h1><label>Email <input value="sam@example.com"></label>
        <label>Password <input type="password" value="hunter2"></label>
        <a href="/me">Signed in as Sam</a><p>1 High Street</p>`,
    );

    expect(await lookText(web, `${SITE}/me`)).not.toMatch(/Sam|sam@|hunter2|High/u);
});

test('leaves out what a page object could not tell apart', async ({ page, web }) => {
    await serve(
        page,
        `<main><button>Edit</button><button>Edit</button>
        <label>Search <input></label><label>Search <input></label>
        <button>Save</button></main>`,
    );

    const { areas, leftOut } = await look(web, `${SITE}/`);

    expect(areas).toEqual([{ role: 'main', parts: [{ role: 'button', name: 'Save' }] }]);
    expect(leftOut).toEqual({ ambiguous: 4 });
});

test('stops at a number of parts that a person can still use', async ({ page, web }) => {
    const words = 'abcdefghijklmnopqrstuvwxyz'.split('').flatMap((one) => [`${one}x`, `${one}y`]);
    await serve(page, words.map((word) => `<a href="/${word}">${word}</a>`).join(''));

    const { areas, leftOut } = await look(web, `${SITE}/`);

    expect(areas.map(({ parts }) => parts.length)).toEqual([20]);
    expect(leftOut).toEqual({ tooMany: 32 });
});

for (const [address, baseURL, path] of [
    [`${SITE}/login?next=%2F#top`, SITE, '/login?next=%2F#top'],
    [`${SITE}/shop/login`, `${SITE}/shop/`, './login'],
    [`${SITE}/login`, `${SITE}/shop/`, `${SITE}/login`],
    [`${SITE}/login`, 'https://other.test', `${SITE}/login`],
    [`${SITE}/login`, '', `${SITE}/login`],
] as const) {
    test(`with "${baseURL}" as baseURL, ${address} has the path ${path}`, async ({ page, web }) => {
        await serve(page, '<button>Go</button>');

        expect(await look(web, address, baseURL)).toMatchObject({ path });
    });
}

test('says where the visitor was sent, without the query', async ({ page, web }) => {
    const script = "if (location.pathname !== '/login') location.href = '/login?token=secret';";
    await serve(page, `<button>Go</button><script>${script}</script>`);

    const found = await look(web, `${SITE}/account`);

    expect(found.sentTo).toBe('/login');
    expect(found.areas).toBeUndefined();
    expect(JSON.stringify(found)).not.toContain('secret');
});

test('says what the server answered, and why a page did not open', async ({ page, web }) => {
    await serve(page, '<button>Go</button>', 404);
    expect(await look(web, `${SITE}/nowhere`)).toMatchObject({ status: 404 });

    await page.unrouteAll();
    await page.route(`${SITE}/**`, async (route) => route.abort('connectionrefused'));
    const { problem, status } = await look(web, `${SITE}/`);
    expect(status).toBeUndefined();
    expect(problem).toMatch(/goto/u);
});
