import { expect, test } from 'bun:test';
import { PassThrough } from 'node:stream';
import { choosePages, pagesToOffer, readChoice } from './choose-pages.ts';

/** The addresses that are offered for links to these addresses. */
const offered = (...addresses: readonly string[]): readonly string[] =>
    pagesToOffer(
        addresses.map((address) => ({ address, label: '' })),
        (name) => name !== 'TakenPage',
    ).map(({ address }) => address);

test('offers each kind of page once, and none that has a page object', () => {
    expect(offered('/', '/item/1', '/item/2', '/taken', '/item/1', '/help.html')).toEqual([
        '/',
        '/item/1',
        '/help.html',
    ]);
});

test('offers no file, no sign-out and nothing without a name', () => {
    expect(offered('/terms.pdf', '/logout', '/account/sign-out', '/log_off', '/17')).toEqual([]);
    expect(pagesToOffer([{ address: '/bye', label: 'Sign out' }], () => true)).toEqual([]);
    expect(offered('/blog/outside', '/v1.2')).toEqual(['/blog/outside', '/v1.2']);
});

test.each([
    ['1 3', [0, 2]],
    ['3, 1,1', [2, 0]],
    ['ALL', [0, 1, 2]],
    ['', []],
    ['4', undefined],
    ['0', undefined],
    ['1 all', undefined],
    ['basket', undefined],
])('reads the answer %j', (answer, chosen) => {
    expect(readChoice(answer, 3)).toEqual(chosen);
});

/** Three pages to choose from. */
const PAGES = ['Home', 'Help', 'Basket'].map((label) => ({
    address: `/${label.toLowerCase()}`,
    className: `${label}Page`,
    label,
}));

/** Answers each question in turn, and then ends the input. Gives the choice and what was shown. */
async function converse(...answers: readonly string[]) {
    const input = Object.assign(new PassThrough(), { isTTY: true });
    const output = Object.assign(new PassThrough(), { isTTY: true });
    const left = [...answers];
    let shown = '';
    output.on('data', (chunk: Buffer) => {
        shown += chunk.toString();
        if (chunk.toString().includes('Which ones?')) {
            const next = left.shift();
            if (next === undefined) {
                input.end();
            } else {
                input.write(`${next}\n`);
            }
        }
    });
    const pages = await choosePages(PAGES, { input, output });
    return { chosen: pages.map(({ className }) => className), shown };
}

test('asks again after an answer that makes no sense', async () => {
    const { chosen, shown } = await converse('9', '1 3');
    expect(chosen).toEqual(['HomePage', 'BasketPage']);
    expect(shown).toContain('Give numbers from 1 to 3.');
});

test('chooses nothing after an empty answer, or when the input ends', async () => {
    expect((await converse('')).chosen).toEqual([]);
    expect((await converse()).chosen).toEqual([]);
});

test('chooses nothing by itself where nobody can answer', async () => {
    const terminal = { input: new PassThrough(), output: new PassThrough() };
    expect(await choosePages(PAGES, terminal)).toEqual([]);
});
